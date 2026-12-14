import type { Tile, TileDecorKind } from './types';

const DECOR_HASH_MAP: Record<TileDecorKind, number> = {
  saddam_head: 1,
  saddam_legs: 2,
  obsidian: 3,
  vesuvius_l: 4,
  vesuvius_r: 5,
  ruins_mural_l: 6,
  ruins_mural_r: 7,
  ruins_free_gold_hand: 8,
  ruins_lintel: 9,
  ruins_column: 10,
  fossil_skull: 11,
  fossil_spine: 12,
  fossil_rib_top: 13,
  fossil_rib_bot: 14,
  fossil_tail: 15,
  cavern_tree_trunk: 16,
  cavern_tree_canopy: 17,
  giant_shroom_stem: 18,
  giant_shroom_cap: 19,
  kaiju_skull_back: 20,
  kaiju_skull_snout: 21,
  kaiju_neck_jaw: 22,
  kaiju_jaw_lower: 23,
  kaiju_dorsal: 24,
  kaiju_rib_l: 25,
  kaiju_rib_r: 26,
  kaiju_arm: 27,
  kaiju_pelvis: 28,
  kaiju_leg: 29,
  kaiju_foot: 30,
  kaiju_tail: 31,
  ribcage_vault_top: 32,
  ribcage_vault_mid: 33,
  ribcage_vault_base: 34,
  kaiju_tail_bend: 35,
  kaiju_tail_tip: 36,
  flesh_eye: 37,
  organ_heart_tl: 38,
  organ_heart_tr: 39,
  organ_heart_bl: 40,
  organ_heart_br: 41,
  organ_stomach_wall: 42,
  organ_gut: 43,
  organ_lung: 44,
  station_conduit: 45,
  station_vent: 46,
  station_pod_bot: 47,
  station_pod_top: 48,
  station_console: 49,
  station_server: 50,
  station_holo: 51,
  lizard_scientist: 52,
  lizard_security: 53,
  ruins_bookshelf: 54,
  ruins_lectern: 55,
  ruins_brazier: 56,
};

export function hashTileDecor(decor: TileDecorKind | undefined, flip = false): number {
  if (!decor) return 0;
  const code = DECOR_HASH_MAP[decor] ?? 0;
  return code ? (code << 1) | (flip ? 1 : 0) : 0;
}

export function canRenderEmptyDecor(
  decor: TileDecorKind,
  belowTile: Tile | undefined,
  isSolidBelow: boolean
): boolean {
  if (
    decor === 'ribcage_vault_top' ||
    decor === 'ribcage_vault_mid' ||
    decor === 'ribcage_vault_base'
  ) {
    return true;
  }
  if (decor === 'cavern_tree_canopy') {
    return belowTile?.decor === 'cavern_tree_trunk';
  }
  if (decor === 'giant_shroom_cap') {
    return belowTile?.decor === 'giant_shroom_stem';
  }
  if (decor === 'station_pod_top') {
    return belowTile?.decor === 'station_pod_bot';
  }
  return isSolidBelow;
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
 * Renders embedded structural reliefs & silhouettes directly onto solid earth tiles
 * (Ancient Ruins temple columns/lintels, murals, and giant fossilized bones).
 */
export function drawSolidEarthDecor(
  ctx: CanvasRenderingContext2D,
  decor: TileDecorKind,
  x: number,
  y: number,
  s: number,
  flip = false,
  time = 0,
  seed = 0,
  lookDx = 0,
  lookDy = 0
): void {
  if (!flip) {
    drawSolidEarthDecorInner(ctx, decor, x, y, s, time, seed, lookDx, lookDy);
    return;
  }
  ctx.save();
  ctx.translate(x + s, y);
  ctx.scale(-1, 1);
  drawSolidEarthDecorInner(ctx, decor, 0, 0, s, time, seed, -lookDx, lookDy);
  ctx.restore();
}

function drawSolidEarthDecorInner(
  ctx: CanvasRenderingContext2D,
  decor: TileDecorKind,
  x: number,
  y: number,
  s: number,
  time = 0,
  seed = 0,
  lookDx = 0,
  lookDy = 0
): void {
  if (decor === 'ruins_mural_l' || decor === 'ruins_mural_r') {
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
    } else {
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
    return;
  }

  if (decor === 'ruins_lintel') {
    ctx.save();
    // Stepped ancient temple cornice + carved dentil frieze inset
    ctx.fillStyle = 'rgba(54, 38, 20, 0.42)';
    ctx.fillRect(x, y + 6, s, 9);
    ctx.fillRect(x, y + s - 11, s, 7);
    ctx.strokeStyle = 'rgba(217, 179, 108, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x + s, y + 6);
    ctx.moveTo(x, y + 16);
    ctx.lineTo(x + s, y + 16);
    ctx.moveTo(x, y + s - 11);
    ctx.lineTo(x + s, y + s - 11);
    ctx.stroke();
    // Repeating carved frieze notches + turquoise inlay dot
    ctx.fillStyle = 'rgba(217, 179, 108, 0.34)';
    for (let dx = 5; dx < s - 5; dx += 11) {
      ctx.fillRect(x + dx, y + 20, 5, 13);
    }
    ctx.fillStyle = 'rgba(45, 212, 191, 0.35)';
    ctx.fillRect(x + s / 2 - 3, y + 9, 6, 4);
    ctx.restore();
    return;
  }

  if (decor === 'ruins_column') {
    ctx.save();
    // Contrasting vertical fluted stone column silhouette embedded inside the tile
    ctx.fillStyle = 'rgba(42, 30, 16, 0.36)';
    ctx.fillRect(x + 11, y, s - 22, s);
    ctx.fillStyle = 'rgba(214, 178, 114, 0.24)';
    ctx.fillRect(x + 14, y, 5, s);
    ctx.fillRect(x + 24, y, 5, s);
    ctx.fillRect(x + 33, y, 4, s);
    // Fluted shadow ribs & column capital collar lines
    ctx.strokeStyle = 'rgba(28, 19, 10, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 11, y);
    ctx.lineTo(x + 11, y + s);
    ctx.moveTo(x + s - 11, y);
    ctx.lineTo(x + s - 11, y + s);
    ctx.moveTo(x + 19, y);
    ctx.lineTo(x + 19, y + s);
    ctx.moveTo(x + 29, y);
    ctx.lineTo(x + 29, y + s);
    ctx.stroke();
    ctx.fillStyle = 'rgba(180, 145, 86, 0.36)';
    ctx.fillRect(x + 7, y + 3, s - 14, 5);
    ctx.fillRect(x + 7, y + s - 8, s - 14, 5);
    ctx.restore();
    return;
  }

  if (decor === 'ruins_bookshelf' || decor === 'ruins_lectern') {
    ctx.save();
    ctx.globalAlpha = 0.72;
    if (decor === 'ruins_bookshelf') {
      // Embedded ancient tablet & scroll alcove silhouette inside solid ruin earth
      ctx.fillStyle = 'rgba(42, 30, 16, 0.45)';
      ctx.fillRect(x + 7, y + 5, s - 14, s - 8);
      ctx.strokeStyle = 'rgba(217, 179, 108, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x + 7, y + 5, s - 14, s - 8);
      for (const sy of [y + 18, y + 33]) {
        ctx.fillStyle = 'rgba(217, 179, 108, 0.32)';
        ctx.fillRect(x + 9, sy, s - 18, 2.5);
      }
      for (const ox of [12, 19, 27, 34]) {
        ctx.fillStyle = ox === 27 ? 'rgba(45, 212, 191, 0.42)' : 'rgba(180, 145, 86, 0.4)';
        ctx.fillRect(x + ox, y + 8, 4.5, 9);
        ctx.fillRect(x + ox, y + 22, 4.5, 10);
      }
    } else {
      // Embedded sandstone pedestal & open scroll relief
      ctx.fillStyle = 'rgba(42, 30, 16, 0.42)';
      ctx.fillRect(x + 17, y + 22, s - 34, s - 24);
      ctx.fillStyle = 'rgba(217, 179, 108, 0.42)';
      ctx.fillRect(x + 12, y + 17, s - 24, 5);
      ctx.fillStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.fillRect(x + 18, y + 14, 6, 3);
      ctx.fillRect(x + s - 24, y + 14, 6, 3);
    }
    ctx.restore();
    return;
  }

  if (
    decor === 'fossil_skull' ||
    decor === 'fossil_spine' ||
    decor === 'fossil_rib_top' ||
    decor === 'fossil_rib_bot' ||
    decor === 'fossil_tail'
  ) {
    ctx.save();
    const boneFill = 'rgba(231, 229, 228, 0.72)';
    const boneShadow = 'rgba(168, 162, 158, 0.75)';
    const boneEdge = 'rgba(41, 37, 36, 0.8)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (decor === 'fossil_skull') {
      // Giant subterranean beast skull with curved horn, eye socket & jagged jaw
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 20);
      ctx.quadraticCurveTo(x + 14, y + 8, x + 32, y + 10);
      ctx.lineTo(x + s - 3, y + 22);
      ctx.lineTo(x + s - 5, y + 32);
      ctx.lineTo(x + 28, y + 32);
      ctx.lineTo(x + 23, y + 37);
      ctx.lineTo(x + 8, y + 38);
      ctx.lineTo(x + 4, y + 29);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sweeping rear horn crest
      ctx.fillStyle = boneShadow;
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 13);
      ctx.quadraticCurveTo(x + 6, y + 4, x + 2, y + 8);
      ctx.quadraticCurveTo(x + 8, y + 15, x + 13, y + 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hollow dark orbital socket & teeth notches
      ctx.fillStyle = 'rgba(28, 25, 23, 0.85)';
      ctx.beginPath();
      ctx.ellipse(x + 24, y + 20, 5.2, 4.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = boneFill;
      for (let tx = 31; tx <= 43; tx += 4) {
        ctx.beginPath();
        ctx.moveTo(x + tx, y + 31);
        ctx.lineTo(x + tx + 2, y + 36);
        ctx.lineTo(x + tx + 4, y + 31);
        ctx.fill();
      }
    } else if (decor === 'fossil_spine') {
      // Segmented thick backbone + dorsal ridge spikes spanning full tile width
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2;
      for (let vx = 4; vx < s - 6; vx += 15) {
        ctx.fillStyle = boneShadow;
        ctx.beginPath();
        ctx.moveTo(x + vx + 3, y + 24);
        ctx.lineTo(x + vx + 7, y + 10);
        ctx.lineTo(x + vx + 11, y + 24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = boneFill;
        ctx.beginPath();
        ctx.roundRect(x + vx, y + 23, 13, 11, 3);
        ctx.fill();
        ctx.stroke();
      }
    } else if (decor === 'fossil_rib_top') {
      // Backbone spine along top half + 3 curving ribs arching down into bottom edge
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2;
      for (let rx = 7; rx <= 39; rx += 16) {
        ctx.fillStyle = boneFill;
        ctx.beginPath();
        ctx.roundRect(x + rx - 5, y + 9, 12, 9, 3);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = boneFill;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(x + rx, y + 18);
        ctx.quadraticCurveTo(x + rx - 3, y + 35, x + rx + 2, y + s);
        ctx.stroke();
        ctx.strokeStyle = boneEdge;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    } else if (decor === 'fossil_rib_bot') {
      // Lower sweeping curve of ribcage tapering cleanly inward
      for (let rx = 7; rx <= 39; rx += 16) {
        ctx.strokeStyle = boneEdge;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(x + rx + 2, y);
        ctx.quadraticCurveTo(x + rx + 6, y + 22, x + rx - 4, y + 40);
        ctx.stroke();

        ctx.strokeStyle = boneFill;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x + rx + 2, y);
        ctx.quadraticCurveTo(x + rx + 6, y + 22, x + rx - 4, y + 40);
        ctx.stroke();
      }
    } else {
      // Tapering jointed tail vertebrae
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 1.8;
      const radii = [5.5, 4.4, 3.4, 2.5];
      for (let i = 0; i < radii.length; i++) {
        const vx = x + 6 + i * 11;
        const vy = y + 24 + i * 2;
        ctx.fillStyle = i % 2 === 0 ? boneFill : boneShadow;
        ctx.beginPath();
        ctx.ellipse(vx, vy, 5.2, radii[i], 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (decor.startsWith('kaiju_')) {
    ctx.save();
    const boneFill = 'rgba(231, 229, 228, 0.86)';
    const boneShadow = 'rgba(168, 162, 158, 0.88)';
    const boneFin = 'rgba(203, 213, 225, 0.88)';
    const boneEdge = 'rgba(28, 25, 23, 0.9)';
    const marrow = 'rgba(41, 37, 36, 0.84)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (decor === 'kaiju_skull_back') {
      // Rear cranium joining upper snout (x=0, y=10..42), spine roof (x=s, y=24..40), & lower jaw hinge (y=s)
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x + 18, y + 5);
      ctx.lineTo(x + 36, y + 8);
      ctx.lineTo(x + 44, y + 18);
      ctx.lineTo(x + s, y + 24);
      ctx.lineTo(x + s, y + 40);
      ctx.lineTo(x + 46, y + 42);
      ctx.lineTo(x + 46, y + s);
      ctx.lineTo(x + 18, y + s);
      ctx.lineTo(x + 18, y + 42);
      ctx.lineTo(x, y + 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deep orbital eye socket + temporal fenestra
      ctx.fillStyle = marrow;
      ctx.beginPath();
      ctx.ellipse(x + 15, y + 22, 8.2, 6.4, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x + 33, y + 26, 5.2, 5.6, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
      ctx.beginPath();
      ctx.arc(x + 14, y + 22, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (decor === 'kaiju_skull_snout') {
      // Heavy upper snout extending cleanly left from skull_back (y=10..42) with serrated upper fangs
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + s, y + 10);
      ctx.quadraticCurveTo(x + 26, y + 8, x + 7, y + 18);
      ctx.quadraticCurveTo(x + 3, y + 31, x + 8, y + 42);
      ctx.lineTo(x + s, y + 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Nasal cavity near snout bridge
      ctx.fillStyle = marrow;
      ctx.beginPath();
      ctx.ellipse(x + 14, y + 22, 4.4, 3.2, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Downward-pointing upper fangs along open mouth roof
      ctx.fillStyle = boneFill;
      for (let tx = 11; tx <= 42; tx += 10) {
        ctx.beginPath();
        ctx.moveTo(x + tx, y + 41);
        ctx.lineTo(x + tx + 4, y + 51);
        ctx.lineTo(x + tx + 8, y + 41);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (decor === 'kaiju_neck_jaw') {
      // Solid mandible hinge receiving skull_back at top (x=18..46, y=0) & continuing left into jaw_lower (x=0, y=16..38)
      ctx.fillStyle = boneShadow;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + 18, y);
      ctx.lineTo(x + 46, y);
      ctx.quadraticCurveTo(x + 48, y + 36, x + 28, y + 38);
      ctx.lineTo(x, y + 38);
      ctx.lineTo(x, y + 16);
      ctx.quadraticCurveTo(x + 16, y + 16, x + 18, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mandible condyle ridge & fossil crack detail
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 33, y + 8);
      ctx.quadraticCurveTo(x + 31, y + 26, x + 12, y + 28);
      ctx.stroke();
    } else if (decor === 'kaiju_jaw_lower') {
      // Armored lower mandible extending cleanly left from neck_jaw (x=s, y=16..38) with upward snapping fangs
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + s, y + 16);
      ctx.lineTo(x + 18, y + 16);
      ctx.lineTo(x + 10, y + 11);
      ctx.quadraticCurveTo(x + 6, y + 26, x + 14, y + 36);
      ctx.quadraticCurveTo(x + 30, y + 40, x + s, y + 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (let tx = 14; tx <= 44; tx += 10) {
        ctx.beginPath();
        ctx.moveTo(x + tx, y + 16);
        ctx.lineTo(x + tx + 4, y + 5);
        ctx.lineTo(x + tx + 8, y + 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (decor === 'kaiju_dorsal') {
      // Continuous horizontal spine ceiling bar (x=0..s, y=24..40) with 3 jagged Godzilla dorsal fins
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.2;
      ctx.fillRect(x, y + 24, s, 16);
      ctx.strokeRect(x, y + 24, s, 16);

      for (let f = 0; f < 3; f++) {
        const fx = x + 4 + f * 17;
        ctx.fillStyle = boneFin;
        ctx.beginPath();
        ctx.moveTo(fx, y + 25);
        ctx.lineTo(fx + 2, y + 8);
        ctx.lineTo(fx + 7, y + 12);
        ctx.lineTo(fx + 10, y + 3);
        ctx.lineTo(fx + 14, y + 25);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Vertebral rib sockets connecting into vault arches below
      ctx.fillStyle = boneShadow;
      ctx.fillRect(x + 18, y + 40, 16, 12);
      ctx.strokeRect(x + 18, y + 40, 16, 12);
    } else if (decor === 'kaiju_rib_l' || decor === 'kaiju_rib_r') {
      const mirror = decor === 'kaiju_rib_r';
      for (let ry = 8; ry <= 40; ry += 16) {
        ctx.strokeStyle = boneEdge;
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        if (mirror) {
          ctx.moveTo(x + 2, y + ry);
          ctx.quadraticCurveTo(x + 34, y + ry + 3, x + 44, y + ry + 14);
        } else {
          ctx.moveTo(x + s - 2, y + ry);
          ctx.quadraticCurveTo(x + 18, y + ry + 3, x + 8, y + ry + 14);
        }
        ctx.stroke();

        ctx.strokeStyle = boneFill;
        ctx.lineWidth = 5;
        ctx.beginPath();
        if (mirror) {
          ctx.moveTo(x + 2, y + ry);
          ctx.quadraticCurveTo(x + 34, y + ry + 3, x + 44, y + ry + 14);
        } else {
          ctx.moveTo(x + s - 2, y + ry);
          ctx.quadraticCurveTo(x + 18, y + ry + 3, x + 8, y + ry + 14);
        }
        ctx.stroke();
      }
    } else if (decor === 'kaiju_arm') {
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(x, y + 22, 22, 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(x + 17, y + 12, 12, 16, 4);
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'kaiju_pelvis') {
      // Heavy hip socket joining spine roof (x=0, y=24..40) and tail bend (x=s, y=22..38)
      ctx.fillStyle = boneShadow;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y + 24);
      ctx.quadraticCurveTo(x + 24, y + 8, x + s, y + 22);
      ctx.lineTo(x + s, y + 38);
      ctx.quadraticCurveTo(x + 26, y + 48, x, y + 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = marrow;
      ctx.beginPath();
      ctx.arc(x + 27, y + 30, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'kaiju_leg') {
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(x + 14, y, 24, s, 4);
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'kaiju_foot') {
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(x + 10, y, 32, 38, 4);
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'kaiju_tail_bend') {
      // Continuous 90-deg tail curve entering left (x=0, y=22..38) and exiting bottom (x=18..34, y=s)
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y + 22);
      ctx.quadraticCurveTo(x + 36, y + 18, x + 34, y + s);
      ctx.lineTo(x + 18, y + s);
      ctx.quadraticCurveTo(x + 20, y + 36, x, y + 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tail joint bands + curved outer dorsal fins
      ctx.fillStyle = boneFin;
      for (const [fx, fy, dx, dy] of [
        [8, 22, 2, -11],
        [23, 25, 11, -9],
        [33, 39, 12, -2],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x + fx - 3, y + fy);
        ctx.lineTo(x + fx + dx, y + fy + dy);
        ctx.lineTo(x + fx + 5, y + fy + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = boneShadow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 22);
      ctx.lineTo(x + 12, y + 37);
      ctx.moveTo(x + 22, y + 30);
      ctx.lineTo(x + 32, y + 38);
      ctx.stroke();
    } else if (decor === 'kaiju_tail') {
      // Vertical middle tail section entering top (x=18..34, y=0) & tapering to bottom (x=20..32, y=s)
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + 18, y);
      ctx.lineTo(x + 34, y);
      ctx.quadraticCurveTo(x + 35, y + 26, x + 32, y + s);
      ctx.lineTo(x + 20, y + s);
      ctx.quadraticCurveTo(x + 21, y + 26, x + 18, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = boneFin;
      for (const fy of [10, 27, 43]) {
        ctx.beginPath();
        ctx.moveTo(x + 33, y + fy - 4);
        ctx.lineTo(x + 45, y + fy);
        ctx.lineTo(x + 33, y + fy + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = boneShadow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 20, y + fy);
        ctx.lineTo(x + 32, y + fy);
        ctx.stroke();
        ctx.strokeStyle = boneEdge;
        ctx.lineWidth = 2.4;
      }
    } else {
      // kaiju_tail_tip: enters top (x=20..32, y=0) and curves down-left to sharp spiked tail point
      ctx.fillStyle = boneFill;
      ctx.strokeStyle = boneEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + 20, y);
      ctx.lineTo(x + 32, y);
      ctx.quadraticCurveTo(x + 32, y + 28, x + 14, y + 46);
      ctx.quadraticCurveTo(x + 20, y + 22, x + 20, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = boneFin;
      for (const [fx, fy] of [
        [31, 12],
        [27, 26],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x + fx, y + fy - 3);
        ctx.lineTo(x + fx + 10, y + fy + 1);
        ctx.lineTo(x + fx - 2, y + fy + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (decor === 'flesh_eye') {
    // MeatCanyon-style grotesque bloodshot eye bulging from wrinkled meat folds
    const cx = x + s / 2;
    const cy = y + s / 2;
    const h = Math.abs(seed | 0);
    const rx = 14.5 + (h % 3);
    const ry = 10.5 + ((h >> 2) % 2);

    // Uncanny periodic blink + saccade + tracking toward Rick
    const blinkCycle = (time * 0.24 + (h % 97) * 0.13) % 1;
    const blinkAmt =
      blinkCycle > 0.91 ? Math.sin(((blinkCycle - 0.91) / 0.09) * Math.PI) : 0;
    const openScaleY = Math.max(0.08, 1 - blinkAmt * 0.95);

    const gazePhase = (time * 0.72 + (h % 53) * 0.31) % 4;
    let targetAngle = Math.atan2(lookDy, lookDx);
    if (gazePhase > 2.4 && gazePhase < 3.25) {
      // Abrupt uncanny darting glance away
      targetAngle += ((h % 2 === 0 ? 1 : -1) * 1.45) + Math.floor(time * 3.5) * 0.4;
    } else if (gazePhase >= 3.25) {
      targetAngle = Math.sin(time * 2.1 + h) * 2.4;
    }
    const twitchX = Math.sin(time * 21 + h) * 0.65;
    const twitchY = Math.cos(time * 17 + h * 1.7) * 0.5;
    const maxOffsetX = rx * 0.36;
    const maxOffsetY = ry * 0.34;
    const dist = Math.hypot(lookDx, lookDy);
    const pull = gazePhase <= 2.4 ? Math.min(1, dist / 95) : 0.85;
    const pupilX = cx + Math.cos(targetAngle) * maxOffsetX * pull + twitchX;
    const pupilY = cy + Math.sin(targetAngle) * maxOffsetY * pull + twitchY;

    ctx.save();
    // Fleshy wrinkled eyelid socket around eyeball
    ctx.fillStyle = '#3b0714';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 3.5, ry + 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crow's-feet wrinkles
    ctx.strokeStyle = 'rgba(28, 4, 10, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - rx - 4, cy - 3);
    ctx.lineTo(cx - rx - 1, cy - 1);
    ctx.moveTo(cx - rx - 4, cy + 3);
    ctx.lineTo(cx - rx - 1, cy + 1);
    ctx.moveTo(cx + rx + 4, cy - 3);
    ctx.lineTo(cx + rx + 1, cy - 1);
    ctx.moveTo(cx + rx + 4, cy + 3);
    ctx.lineTo(cx + rx + 1, cy + 1);
    ctx.stroke();

    // Clip to blinking eyeball aperture
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, openScaleY);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Jaundiced off-white sclera + bloodshot inner rim
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);

    const rimShade = ctx.createRadialGradient(0, 0, rx * 0.4, 0, 0, rx);
    rimShade.addColorStop(0, 'rgba(220, 38, 38, 0)');
    rimShade.addColorStop(1, 'rgba(153, 27, 27, 0.42)');
    ctx.fillStyle = rimShade;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);

    // Squiggly red bloodshot capillaries
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-rx + 1, -2);
    ctx.lineTo(-rx * 0.55, -1);
    ctx.lineTo(-rx * 0.35, -4);
    ctx.moveTo(rx - 1, 2);
    ctx.lineTo(rx * 0.5, 1);
    ctx.lineTo(rx * 0.3, 4);
    ctx.moveTo(-2, -ry + 1);
    ctx.lineTo(-1, -ry * 0.45);
    ctx.stroke();

    // Iris + dilating pupil
    const pxRel = pupilX - cx;
    const pyRel = pupilY - cy;
    const irisR = 5.4;
    ctx.fillStyle = h % 3 === 0 ? '#a16207' : '#991b1b';
    ctx.beginPath();
    ctx.arc(pxRel, pyRel, irisR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    const dilate = 2.1 + Math.sin(time * 4.5 + h) * 0.55;
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(pxRel, pyRel, dilate, 0, Math.PI * 2);
    ctx.fill();

    // Wet uncanny eyeball glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(pxRel - 2, pyRel - 2, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Thick fleshy eyelid rims
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry * openScaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (
    decor === 'organ_heart_tl' ||
    decor === 'organ_heart_tr' ||
    decor === 'organ_heart_bl' ||
    decor === 'organ_heart_br'
  ) {
    // 2x2 Colossal beating anatomical heart with aortic vessels & coronary arteries
    const beat = Math.pow(Math.max(0, Math.sin(time * 4.4)), 6);
    const pulseScale = 1 + beat * 0.055;
    const ox = decor === 'organ_heart_tl' || decor === 'organ_heart_bl' ? x + s : x;
    const oy = decor === 'organ_heart_tl' || decor === 'organ_heart_tr' ? y + s : y;

    // Soft organic pericardial recess gradient centered on the heart (no square cutout!)
    const recessGrad = ctx.createRadialGradient(ox, oy, s * 0.25, ox, oy, s * 0.96);
    recessGrad.addColorStop(0, 'rgba(22, 4, 10, 0.78)');
    recessGrad.addColorStop(0.68, 'rgba(28, 5, 12, 0.45)');
    recessGrad.addColorStop(1, 'rgba(28, 5, 12, 0)');
    ctx.save();
    ctx.fillStyle = recessGrad;
    ctx.fillRect(x, y, s, s);
    ctx.restore();

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-ox, -oy);

    if (decor === 'organ_heart_tl') {
      // Superior vena cava & left pulmonary bulge curving smoothly into surrounding meat
      ctx.fillStyle = '#4c1d95';
      ctx.strokeStyle = '#2e1065';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 22, y + 2);
      ctx.quadraticCurveTo(x + 25, y + 12, x + 23, y + 20);
      ctx.lineTo(x + 35, y + 20);
      ctx.quadraticCurveTo(x + 33, y + 10, x + 36, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = '#3b0714';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + s, y + 14);
      ctx.quadraticCurveTo(x + 12, y + 10, x + 10, y + s);
      ctx.lineTo(x + s, y + s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'organ_heart_tr') {
      // Thick arched aorta & right atrium bulge
      ctx.fillStyle = '#be123c';
      ctx.strokeStyle = '#450a18';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 22);
      ctx.quadraticCurveTo(x + 12, y + 2, x + 28, y + 6);
      ctx.lineTo(x + 24, y + 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.moveTo(x, y + 14);
      ctx.quadraticCurveTo(x + s - 8, y + 12, x + s - 6, y + s);
      ctx.lineTo(x, y + s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (decor === 'organ_heart_bl') {
      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = '#3b0714';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 10, y);
      ctx.quadraticCurveTo(x + 14, y + s - 6, x + s, y + s - 4);
      ctx.lineTo(x + s, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#881337';
      ctx.strokeStyle = '#3b0714';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s - 6, y);
      ctx.quadraticCurveTo(x + s - 12, y + s - 8, x, y + s - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Coronary arteries crawling across heart tissue
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + s * 0.35, y + 8);
    ctx.quadraticCurveTo(x + s * 0.55, y + s * 0.5, x + s * 0.4, y + s - 8);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (decor === 'organ_stomach_wall') {
    // Thick muscular gastric lining with corrugated pink-rose rugae folds
    ctx.save();
    const gShade = ctx.createRadialGradient(x + s / 2, y + s / 2, 4, x + s / 2, y + s / 2, s * 0.6);
    gShade.addColorStop(0, 'rgba(136, 19, 55, 0.45)');
    gShade.addColorStop(1, 'rgba(136, 19, 55, 0)');
    ctx.fillStyle = gShade;
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.42)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let row = 0; row < 3; row++) {
      const ry = y + 10 + row * 14;
      ctx.beginPath();
      ctx.moveTo(x + 3, ry);
      ctx.quadraticCurveTo(x + s * 0.28, ry - 5, x + s * 0.5, ry);
      ctx.quadraticCurveTo(x + s * 0.75, ry + 5, x + s - 3, ry);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (decor === 'organ_gut') {
    // Glossy coiled pink-mauve intestinal loops embedded smoothly into surrounding flesh
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const cy = y + 13 + i * 22;
      // Soft dark recessed crease behind each coil rather than a square box
      ctx.fillStyle = 'rgba(43, 6, 16, 0.58)';
      ctx.beginPath();
      ctx.roundRect(x, cy - 11, s, 22, 11);
      ctx.fill();

      ctx.fillStyle = i % 2 === 0 ? '#be5a6c' : '#a84458';
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(x + 2, cy - 9, s - 4, 18, 9);
      ctx.fill();
      ctx.stroke();

      // Segmented haustra creases + wet mucus highlight
      ctx.strokeStyle = 'rgba(76, 5, 25, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x + 16, cy - 7);
      ctx.quadraticCurveTo(x + 14, cy, x + 16, cy + 7);
      ctx.moveTo(x + 32, cy - 7);
      ctx.quadraticCurveTo(x + 34, cy, x + 32, cy + 7);
      ctx.stroke();

      ctx.fillStyle = 'rgba(254, 205, 211, 0.34)';
      ctx.beginPath();
      ctx.ellipse(x + s * 0.5, cy - 4, 13, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (decor === 'organ_lung') {
    // Spongy marbled rose-plum bronchial lung lobe
    ctx.save();
    ctx.fillStyle = 'rgba(159, 18, 57, 0.45)';
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 3, s - 8, s - 6, 12);
    ctx.fill();
    ctx.strokeStyle = '#3b0714';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Pale branching bronchioles
    ctx.strokeStyle = 'rgba(253, 164, 175, 0.55)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + s - 4, y + 12);
    ctx.lineTo(x + s * 0.45, y + s * 0.5);
    ctx.lineTo(x + 12, y + 14);
    ctx.moveTo(x + s * 0.45, y + s * 0.5);
    ctx.lineTo(x + 14, y + s - 12);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (decor === 'station_conduit') {
    // Sleek copper & cyan power conduit pipes bolted across brushed metallic bulkhead
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 4, y + 12, s - 8, 24);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 4, y + 12, s - 8, 24);

    // Parallel power/coolant conduit tubes
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(x, y + 16, s, 5);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x, y + 17, s, 1.8);

    ctx.fillStyle = '#b45309';
    ctx.fillRect(x, y + 26, s, 5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(x, y + 27, s, 1.6);

    // Central junction clamp & glowing telemetry node
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + s / 2 - 6, y + 13, 12, 22);
    ctx.strokeStyle = '#94a3b8';
    ctx.strokeRect(x + s / 2 - 6, y + 13, 12, 22);
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(x + s / 2, y + s / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (decor === 'station_vent') {
    // Precision stainless-steel air/sterilization vent grille with dim UV cyan backing
    ctx.save();
    ctx.fillStyle = '#091924';
    ctx.fillRect(x + 7, y + 9, s - 14, s - 18);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 7, y + 9, s - 14, s - 18);

    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.fillRect(x + 9, y + 11, s - 18, s - 22);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    for (let ly = y + 14; ly <= y + s - 13; ly += 6) {
      ctx.beginPath();
      ctx.moveTo(x + 10, ly);
      ctx.lineTo(x + s - 10, ly);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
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
  time: number,
  cracked = false,
  flip = false
): void {
  if (!flip) {
    drawTileDecorInner(ctx, decor, x, y, s, time, cracked);
    return;
  }
  ctx.save();
  ctx.translate(x + s, y);
  ctx.scale(-1, 1);
  drawTileDecorInner(ctx, decor, 0, 0, s, time, cracked);
  ctx.restore();
}

function drawTileDecorInner(
  ctx: CanvasRenderingContext2D,
  decor: TileDecorKind,
  x: number,
  y: number,
  s: number,
  time: number,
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

    case 'cavern_tree_trunk': {
      // Gnarled bioluminescent subterranean tree trunk anchored with splayed mossy roots
      const cx = x + s / 2;
      ctx.globalAlpha = 0.88;

      // Splayed subterranean roots gripping the cavern floor
      ctx.fillStyle = '#3b2416';
      ctx.strokeStyle = '#1c1008';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 21, floorY);
      ctx.quadraticCurveTo(cx - 12, floorY - 11, cx - 9, y + 6);
      ctx.lineTo(cx - 7, y);
      ctx.lineTo(cx + 7, y);
      ctx.lineTo(cx + 9, y + 6);
      ctx.quadraticCurveTo(cx + 12, floorY - 11, cx + 21, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bark ridge shadows + glowing cyan-teal bioluminescent sap veins
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 3, y + 3);
      ctx.quadraticCurveTo(cx - 5, y + 26, cx - 10, floorY - 4);
      ctx.moveTo(cx + 3, y + 5);
      ctx.quadraticCurveTo(cx + 4, y + 28, cx + 8, floorY - 4);
      ctx.stroke();

      // Mossy turf collar at root base
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.ellipse(cx, floorY - 2, 18, 4, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'cavern_tree_canopy': {
      // Wide lush subterranean fern-leaf & spore crown extending smoothly above trunk
      const cx = x + s / 2;
      const cy = y + s * 0.54;
      const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 52);
      glow.addColorStop(0, 'rgba(45, 212, 191, 0.28)');
      glow.addColorStop(1, 'rgba(13, 148, 136, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.fill();

      // Forked upper tree branches entering the crown from bottom center
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, y + s);
      ctx.lineTo(cx, cy + 4);
      ctx.moveTo(cx, cy + 8);
      ctx.lineTo(cx - 18, cy - 4);
      ctx.moveTo(cx, cy + 6);
      ctx.lineTo(cx + 19, cy - 5);
      ctx.stroke();

      // Hanging glowing moss tendrils
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
      ctx.lineWidth = 1.6;
      for (const ox of [-28, -14, 15, 29]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy + 8);
        ctx.lineTo(cx + ox - 1, cy + 20);
        ctx.stroke();
      }

      // Multi-lobed emerald/teal leaf canopy (88px wide!)
      ctx.fillStyle = '#0f5c54';
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(cx - 21, cy + 2, 22, 14, -0.15, 0, Math.PI * 2);
      ctx.ellipse(cx + 21, cy + 2, 22, 14, 0.15, 0, Math.PI * 2);
      ctx.ellipse(cx, cy - 8, 28, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Dappled glowing bioluminescent canopy highlights & spore flecks
      ctx.fillStyle = '#14b8a6';
      ctx.beginPath();
      ctx.ellipse(cx - 15, cy - 3, 14, 8, -0.1, 0, Math.PI * 2);
      ctx.ellipse(cx + 16, cy - 2, 14, 8, 0.1, 0, Math.PI * 2);
      ctx.ellipse(cx, cy - 12, 19, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(153, 246, 228, 0.8)';
      for (const [dx, dy, rad] of [
        [-22, 0, 2],
        [-8, -14, 2.3],
        [9, -12, 1.9],
        [23, 1, 2],
        [0, -4, 2.2],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'giant_shroom_stem': {
      // Towering ringed pale-lavender fungal stalk rising out of cavern moss
      const cx = x + s / 2;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 14, floorY);
      ctx.quadraticCurveTo(cx - 10, y + s * 0.5, cx - 8, y);
      ctx.lineTo(cx + 8, y);
      ctx.quadraticCurveTo(cx + 10, y + s * 0.5, cx + 14, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Shaded side + glowing mycelium veil collar
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.beginPath();
      ctx.moveTo(cx + 1, y);
      ctx.lineTo(cx + 8, y);
      ctx.quadraticCurveTo(cx + 10, y + s * 0.5, cx + 14, floorY);
      ctx.lineTo(cx + 2, floorY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 9, y + 18);
      ctx.quadraticCurveTo(cx, y + 23, cx + 9, y + 18);
      ctx.stroke();

      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.ellipse(cx, floorY - 2, 16, 3.8, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'giant_shroom_cap': {
      // Huge glowing violet-magenta cavern umbrella cap (84px wide!)
      const cx = x + s / 2;
      const stemTopY = y + s;
      const capY = y + s * 0.6;

      // Soft magenta/teal spore halo
      const halo = ctx.createRadialGradient(cx, capY - 4, 8, cx, capY, 48);
      halo.addColorStop(0, 'rgba(192, 132, 252, 0.36)');
      halo.addColorStop(1, 'rgba(126, 34, 206, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, capY, 48, 0, Math.PI * 2);
      ctx.fill();

      // Upper stalk meeting underside of giant cap
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.fillRect(cx - 8, capY + 2, 16, stemTopY - capY);
      ctx.strokeRect(cx - 8, capY + 2, 16, stemTopY - capY);

      // Glowing underside radial gills
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.ellipse(cx, capY + 5, 36, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.55)';
      ctx.lineWidth = 1.2;
      for (const gx of [-26, -16, -6, 6, 16, 26]) {
        ctx.beginPath();
        ctx.moveTo(cx + gx * 0.35, capY + 4);
        ctx.lineTo(cx + gx, capY + 8);
        ctx.stroke();
      }

      // Bulbous bioluminescent cap dome
      ctx.fillStyle = '#7e22ce';
      ctx.strokeStyle = '#3b0764';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, capY + 2, 41, 22, 0, Math.PI, Math.PI * 2);
      ctx.quadraticCurveTo(cx, capY + 9, cx - 41, capY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Upper highlight band + luminous teal/lavender cap spots
      ctx.fillStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.beginPath();
      ctx.ellipse(cx - 6, capY - 9, 25, 9, -0.06, Math.PI, Math.PI * 2);
      ctx.fill();

      for (const [sx, sy, rx, ry, col] of [
        [-24, -4, 4.5, 3.2, '#e9d5ff'],
        [-8, -13, 5.2, 3.4, '#5eead4'],
        [12, -11, 4.6, 3.1, '#e9d5ff'],
        [26, -3, 3.8, 2.7, '#99f6e4'],
        [2, -4, 3.5, 2.5, '#f3e8ff'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(cx + sx, capY + sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'ribcage_vault_top':
    case 'ribcage_vault_mid':
    case 'ribcage_vault_base': {
      // Colossal background fossil ribs arching through the open cavern interior
      const fill = 'rgba(214, 211, 209, 0.34)';
      const edge = 'rgba(28, 25, 23, 0.48)';
      const shade = 'rgba(120, 113, 108, 0.32)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (decor === 'ribcage_vault_top') {
        ctx.fillStyle = fill;
        ctx.strokeStyle = edge;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 12, y);
        ctx.lineTo(x + 36, y);
        ctx.quadraticCurveTo(x + 44, y + 26, x + 40, y + s);
        ctx.lineTo(x + 22, y + s);
        ctx.quadraticCurveTo(x + 24, y + 24, x + 12, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Vertebral arch collar along cavern spine ceiling
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.roundRect(x + 8, y + 1, 32, 9, 4);
        ctx.fill();
        ctx.stroke();
      } else if (decor === 'ribcage_vault_mid') {
        ctx.fillStyle = fill;
        ctx.strokeStyle = edge;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 22, y);
        ctx.lineTo(x + 40, y);
        ctx.quadraticCurveTo(x + 43, y + 26, x + 36, y + s);
        ctx.lineTo(x + 18, y + s);
        ctx.quadraticCurveTo(x + 25, y + 26, x + 22, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Subtle marrow crack line
        ctx.strokeStyle = shade;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 31, y + 10);
        ctx.quadraticCurveTo(x + 34, y + 26, x + 27, y + s - 10);
        ctx.stroke();
      } else {
        // Tapered lower rib root meeting the cavern floor
        ctx.fillStyle = fill;
        ctx.strokeStyle = edge;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 18, y);
        ctx.lineTo(x + 36, y);
        ctx.quadraticCurveTo(x + 29, y + 28, x + 22, y + s);
        ctx.lineTo(x + 8, y + s);
        ctx.quadraticCurveTo(x + 15, y + 28, x + 18, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.roundRect(x + 5, floorY - 7, 22, 7, 3);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'station_pod_bot': {
      // Lower half of 2-tile tall glowing cyan Bio-Stasis Pod + Lizard Specimen legs/tail
      const cx = x + s / 2;
      const pulse = 0.65 + 0.35 * Math.sin(time * 3.2 + x * 0.1);
      ctx.globalAlpha = 0.94;

      // Brushed titanium cylinder backing & glowing stasis fluid
      ctx.fillStyle = 'rgba(8, 51, 68, 0.85)';
      ctx.fillRect(x + 9, y, s - 18, floorY - y - 6);
      ctx.fillStyle = `rgba(34, 211, 238, ${(0.22 * pulse).toFixed(2)})`;
      ctx.fillRect(x + 11, y, s - 22, floorY - y - 7);

      // Suspended lizard-person lower body & scaly tail floating inside pod
      const bob = Math.sin(time * 2.1 + x) * 1.6;
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 2, y + 18 + bob);
      ctx.quadraticCurveTo(cx - 10, y + 28 + bob, cx - 5, y + 36 + bob);
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(cx - 5, y + 2 + bob, 10, 17);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(cx - 5, y + 19 + bob, 4, 11);
      ctx.fillRect(cx + 1, y + 19 + bob, 4, 11);

      // Rising micro-bubbles
      const bY = floorY - 10 - ((time * 22 + x) % 34);
      ctx.fillStyle = 'rgba(165, 243, 252, 0.8)';
      ctx.beginPath();
      ctx.arc(cx + 7, bY, 1.5, 0, Math.PI * 2);
      ctx.arc(cx - 8, floorY - 12 - ((time * 18 + 14) % 30), 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Heavy clinical metallic floor plinth & glass side rails
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 9, y - 1, s - 18, floorY - y - 6);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x + 5, floorY - 8, s - 10, 8, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(cx - 6, floorY - 5, 12, 2);
      break;
    }

    case 'station_pod_top': {
      // Upper half of 2-tile tall Bio-Stasis Pod + suspended Lizard-Person head & chest
      const cx = x + s / 2;
      const pulse = 0.65 + 0.35 * Math.sin(time * 3.2 + x * 0.1);
      ctx.globalAlpha = 0.94;

      ctx.fillStyle = 'rgba(8, 51, 68, 0.85)';
      ctx.fillRect(x + 9, y + 8, s - 18, s - 8);
      ctx.fillStyle = `rgba(34, 211, 238, ${(0.22 * pulse).toFixed(2)})`;
      ctx.fillRect(x + 11, y + 8, s - 22, s - 8);

      // Lizard-person torso, snout head & closed/slit eyes floating inside fluid
      const bob = Math.sin(time * 2.1 + x) * 1.6;
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(cx - 6, y + 34 + bob, 12, 14);
      // Reptilian head + elongated snout
      ctx.beginPath();
      ctx.arc(cx - 1, y + 24 + bob, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.roundRect(cx + 1, y + 22 + bob, 8, 5.5, 2.5);
      ctx.fill();
      // Golden reptilian eye
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx + 3, y + 22.5 + bob, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // Breathing tube connected to upper cap
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + 6, y + 25 + bob);
      ctx.quadraticCurveTo(cx + 10, y + 16, cx + 4, y + 8);
      ctx.stroke();

      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 9, y + 8, s - 18, s - 6);

      // Clinical upper metallic dome cap
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 2, s - 12, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(cx - 5, y + 5, 10, 2);
      break;
    }

    case 'station_console': {
      // Sleek sterile laboratory console desk with glowing cyan waveform monitor
      ctx.globalAlpha = 0.94;
      // Angled steel base pedestal
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 9, floorY);
      ctx.lineTo(x + 12, floorY - 19);
      ctx.lineTo(x + s - 10, floorY - 19);
      ctx.lineTo(x + s - 8, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Desk top & keyboard LEDs
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x + 8, floorY - 21, s - 16, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 12, floorY - 20, 6, 2);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(x + 21, floorY - 20, 4, 2);

      // Glowing monitor housing
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x + 10, floorY - 40, s - 20, 17, 2.5);
      ctx.fill();
      ctx.stroke();

      // Screen & animated ECG / radar waveform
      ctx.fillStyle = '#082f49';
      ctx.fillRect(x + 12.5, floorY - 37.5, s - 25, 12);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.5;
      const scan = (time * 26) % (s - 28);
      ctx.beginPath();
      ctx.moveTo(x + 14, floorY - 31.5);
      ctx.lineTo(x + 14 + scan * 0.45, floorY - 31.5);
      ctx.lineTo(x + 14 + scan * 0.65, floorY - 36);
      ctx.lineTo(x + 14 + scan * 0.85, floorY - 27.5);
      ctx.lineTo(x + s - 14, floorY - 31.5);
      ctx.stroke();
      break;
    }

    case 'station_server': {
      // Sterile mainframe rack with blinking cyan/emerald/amber telemetry LEDs
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x + 9, y + 4, s - 18, floorY - y - 4, 2);
      ctx.fill();
      ctx.stroke();

      // Brushed-steel server blades & blinking LEDs
      for (let b = 0; b < 4; b++) {
        const by = y + 8 + b * 9;
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + 12, by, s - 24, 6.5);
        const blinkA = Math.sin(time * 5 + b * 1.7 + x) > 0;
        const blinkB = Math.cos(time * 3.8 + b * 2.1) > 0.2;
        ctx.fillStyle = blinkA ? '#22d3ee' : '#0e7490';
        ctx.fillRect(x + 14, by + 2, 3, 2.5);
        ctx.fillStyle = blinkB ? '#34d399' : '#065f46';
        ctx.fillRect(x + 19, by + 2, 3, 2.5);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x + 25, by + 2.2, 9, 2);
      }
      break;
    }

    case 'station_holo': {
      // Pedestal projecting a rotating cyan wireframe subterranean hologram
      const cx = x + s / 2;
      const cy = floorY - 28;
      ctx.globalAlpha = 0.94;

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 11, floorY);
      ctx.lineTo(x + 15, floorY - 14);
      ctx.lineTo(x + s - 15, floorY - 14);
      ctx.lineTo(x + s - 11, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Emitter lens & projection cone
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(cx - 7, floorY - 16, 14, 3);
      const coneGrad = ctx.createLinearGradient(cx, floorY - 16, cx, cy - 14);
      coneGrad.addColorStop(0, 'rgba(34, 211, 238, 0.34)');
      coneGrad.addColorStop(1, 'rgba(34, 211, 238, 0.04)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(cx - 7, floorY - 16);
      ctx.lineTo(cx - 17, cy - 12);
      ctx.lineTo(cx + 17, cy - 12);
      ctx.lineTo(cx + 7, floorY - 16);
      ctx.closePath();
      ctx.fill();

      // Rotating cyan wireframe planet / subterranean ring
      const spinRx = Math.max(2.5, Math.abs(Math.cos(time * 1.6)) * 12);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, spinRx, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 12, 4, 0.25, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'lizard_scientist': {
      ctx.globalAlpha = 0.96;
      drawLizardScientistSprite(ctx, x + s / 2, floorY, time, x * 0.2);
      break;
    }

    case 'lizard_security': {
      ctx.globalAlpha = 0.96;
      drawLizardSecuritySprite(ctx, x + s / 2, floorY, time, x * 0.17);
      break;
    }

    case 'ruins_bookshelf': {
      // Carved sandstone archive shelf stacked with ancient scrolls & leather codices
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = '#3f2e1d';
      ctx.strokeStyle = '#927039';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 5, s - 12, s - 5, [4, 4, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Upper & lower recessed shelf bays
      for (const shelfY of [y + 10, y + 29]) {
        ctx.fillStyle = '#1c140c';
        ctx.fillRect(x + 9, shelfY, s - 18, 15);
      }
      // Colorful aged tomes & rolled parchment scrolls
      const tomes = [
        { ox: 10, w: 5, h: 12, col: '#b45309' },
        { ox: 16, w: 4, h: 13, col: '#0f766e' },
        { ox: 21, w: 6, h: 11, col: '#991b1b' },
        { ox: 28, w: 5, h: 13, col: '#ca8a04' },
        { ox: 34, w: 5, h: 12, col: '#475569' },
      ];
      for (const t of tomes) {
        ctx.fillStyle = t.col;
        ctx.fillRect(x + t.ox, y + 25 - t.h, t.w, t.h);
        ctx.fillStyle = '#e7dec8';
        ctx.fillRect(x + t.ox + 1, y + 27 - t.h, t.w - 2, 1.5);
      }
      // Rolled scrolls & turquoise tablet on lower shelf
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#d6c3a1';
        ctx.beginPath();
        ctx.ellipse(x + 15 + i * 7, y + 39, 2.8, 4.5, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c4024';
        ctx.beginPath();
        ctx.arc(x + 15 + i * 7, y + 36.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(x + 35, y + 34, 4, 8);
      break;
    }

    case 'ruins_lectern': {
      // Carved limestone podium holding a glowing ancient rune tome
      ctx.globalAlpha = 0.94;
      const cx = x + s / 2;
      ctx.fillStyle = '#473624';
      ctx.strokeStyle = '#a17c42';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx - 10, floorY);
      ctx.lineTo(cx - 6, floorY - 22);
      ctx.lineTo(cx + 6, floorY - 22);
      ctx.lineTo(cx + 10, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Angled stone slab & open golden scroll-book
      ctx.fillStyle = '#6c512c';
      ctx.fillRect(cx - 12, floorY - 26, 24, 5);
      ctx.fillStyle = '#f5e7c9';
      ctx.beginPath();
      ctx.moveTo(cx - 10, floorY - 26);
      ctx.lineTo(cx, floorY - 29);
      ctx.lineTo(cx + 10, floorY - 26);
      ctx.lineTo(cx + 9, floorY - 22);
      ctx.lineTo(cx, floorY - 24);
      ctx.lineTo(cx - 9, floorY - 22);
      ctx.closePath();
      ctx.fill();
      const pulse = 0.65 + 0.35 * Math.sin(time * 3.5 + x * 0.2);
      ctx.fillStyle = `rgba(45, 212, 191, ${pulse.toFixed(2)})`;
      ctx.fillRect(cx - 6, floorY - 26, 4, 2);
      ctx.fillRect(cx + 2, floorY - 26, 4, 2);
      break;
    }

    case 'ruins_brazier': {
      // Ancient bronze tripod fire bowl lighting up man-made temple & library halls
      ctx.globalAlpha = 0.95;
      const cx = x + s / 2;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, floorY);
      ctx.lineTo(cx - 5, floorY - 14);
      ctx.moveTo(cx + 8, floorY);
      ctx.lineTo(cx + 5, floorY - 14);
      ctx.stroke();

      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - 11, floorY - 18);
      ctx.quadraticCurveTo(cx, floorY - 10, cx + 11, floorY - 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const flick = Math.sin(time * 10 + x) * 2.2;
      const glow = ctx.createRadialGradient(cx, floorY - 23, 2, cx, floorY - 23, 20);
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
      glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, floorY - 23, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(cx - 6, floorY - 18);
      ctx.quadraticCurveTo(cx - 2, floorY - 30 - flick, cx, floorY - 32 - flick * 0.6);
      ctx.quadraticCurveTo(cx + 4, floorY - 28 + flick * 0.4, cx + 6, floorY - 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx, floorY - 22, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'obsidian':
    case 'ruins_mural_l':
    case 'ruins_mural_r':
    case 'ruins_lintel':
    case 'ruins_column':
    case 'fossil_skull':
    case 'fossil_spine':
    case 'fossil_rib_top':
    case 'fossil_rib_bot':
    case 'fossil_tail':
    case 'kaiju_skull_back':
    case 'kaiju_skull_snout':
    case 'kaiju_neck_jaw':
    case 'kaiju_jaw_lower':
    case 'kaiju_dorsal':
    case 'kaiju_rib_l':
    case 'kaiju_rib_r':
    case 'kaiju_arm':
    case 'kaiju_pelvis':
    case 'kaiju_leg':
    case 'kaiju_foot':
    case 'kaiju_tail':
    case 'kaiju_tail_bend':
    case 'kaiju_tail_tip':
      break;
  }

  ctx.restore();
}

export function drawLizardScientistSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  floorY: number,
  time: number,
  seed: number,
  walkPhase = 0
): void {
  const idleBob = Math.sin(time * 2.8 + seed) * 0.9;
  const step = walkPhase ? Math.sin(walkPhase * 2.4) * 2.6 : 0;

  // Scaly green reptilian tail curving behind lab coat
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4, floorY - 9);
  ctx.quadraticCurveTo(cx - 16, floorY - 6, cx - 19, floorY - 14 + idleBob);
  ctx.stroke();

  // Legs & clinical boots (animated stride when patrolling)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 5 + step, floorY - 10, 4, 10);
  ctx.fillRect(cx + 1 - step, floorY - 10, 4, 10);

  // Crisp sterile white lab coat over teal scrubs
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(cx - 8, floorY - 28 + idleBob, 16, 20, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(cx - 2.5, floorY - 27 + idleBob, 5, 11);

  // Lizard-person head, crest & elongated snout
  ctx.fillStyle = '#22c55e';
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, floorY - 34 + idleBob, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.roundRect(cx + 2, floorY - 36 + idleBob, 9.5, 5.5, 2.5);
  ctx.fill();
  ctx.stroke();

  // Blinking golden slit eye
  const blink = ((time * 0.35 + seed * 0.25) % 1) > 0.93;
  if (blink) {
    ctx.strokeStyle = '#14532d';
    ctx.beginPath();
    ctx.moveTo(cx + 2.5, floorY - 35.5 + idleBob);
    ctx.lineTo(cx + 6, floorY - 35.5 + idleBob);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx + 4, floorY - 35.5 + idleBob, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(cx + 3.7, floorY - 37 + idleBob, 0.9, 3);
  }

  // Occasional flicking forked pink tongue
  const tongueCycle = (time * 0.5 + seed * 0.4) % 1;
  if (tongueCycle > 0.88) {
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + 11.5, floorY - 33 + idleBob);
    ctx.lineTo(cx + 16, floorY - 33 + idleBob);
    ctx.lineTo(cx + 18, floorY - 35 + idleBob);
    ctx.moveTo(cx + 16, floorY - 33 + idleBob);
    ctx.lineTo(cx + 18, floorY - 31 + idleBob);
    ctx.stroke();
  }

  // Glowing cyan datapad held in front
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx + 5, floorY - 24 + idleBob, 7, 9);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx + 6, floorY - 23 + idleBob, 5, 7);
}

export function drawLizardSecuritySprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  floorY: number,
  time: number,
  seed: number,
  walkPhase = 0
): void {
  const idleBob = Math.sin(time * 2.5 + seed) * 0.8;
  const step = walkPhase ? Math.sin(walkPhase * 2.6) * 2.8 : 0;

  // Armored scaly tail
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4, floorY - 9);
  ctx.quadraticCurveTo(cx - 17, floorY - 5, cx - 20, floorY - 13 + idleBob);
  ctx.stroke();

  // Sleek dark-slate tactical armor suit
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 5 + step, floorY - 10, 4, 10);
  ctx.fillRect(cx + 1 - step, floorY - 10, 4, 10);
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - 8, floorY - 28 + idleBob, 16, 19, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(cx - 2, floorY - 24 + idleBob, 4, 4);

  // Lizard head & snout + glowing tactical cyan visor
  ctx.fillStyle = '#16a34a';
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, floorY - 34 + idleBob, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.roundRect(cx + 2, floorY - 36 + idleBob, 9.5, 5.5, 2.5);
  ctx.fill();
  ctx.stroke();

  // Glowing cyan visor strip
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(cx + 1, floorY - 37.2 + idleBob, 7.5, 3);
  ctx.fillStyle = '#67e8f9';
  ctx.fillRect(cx + 2, floorY - 36.6 + idleBob, 5.5, 1.5);

  // Glowing plasma blaster held forward
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(cx + 4, floorY - 24 + idleBob, 13, 5, 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx + 5, floorY - 20 + idleBob, 4, 5);
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(cx + 17.5, floorY - 21.5 + idleBob, 2.1, 0, Math.PI * 2);
  ctx.fill();
}
