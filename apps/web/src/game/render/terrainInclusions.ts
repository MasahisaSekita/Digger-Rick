import type { EarthTileType } from '../types';

export function tileVisualHash(r: number, c: number, variant: number): number {
  let h = (r * 374761393 + c * 668265263 + variant * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function drawBuriedResume(ctx: CanvasRenderingContext2D, borderColor: string): void {
  ctx.fillStyle = '#c8bca2';
  ctx.beginPath();
  ctx.roundRect(-5.5, -6, 11, 13, 1.4);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(-5.5, -6, 11, 13);
  ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
  ctx.fillRect(-3.5, -3.5, 7, 1.3);
  ctx.fillStyle = 'rgba(100, 116, 139, 0.65)';
  ctx.fillRect(-3.5, -0.5, 6, 1);
  ctx.fillRect(-3.5, 1.8, 4.8, 1);
  ctx.fillStyle = 'rgba(185, 48, 48, 0.75)';
  ctx.fillRect(-3.5, 4, 6, 1.6);
}

export function drawTerrainInclusion(
  ctx: CanvasRenderingContext2D,
  type: EarthTileType,
  r: number,
  hash: number,
  x: number,
  y: number,
  s: number
): void {
  const roll = (hash >>> 5) % 100;
  const threshold =
    type === 'rock' ||
    type === 'ruin_stone' ||
    type === 'moss_earth' ||
    type === 'hellstone' ||
    type === 'flesh_mass' ||
    type === 'station_alloy'
      ? 26
      : type === 'clay'
      ? 22
      : 23;
  if (roll >= threshold) return;

  const ox = x + 15 + ((hash >>> 12) % 21);
  const oy = y + 16 + ((hash >>> 17) % 20);
  const tilt = ((((hash >>> 22) % 9) - 4) * 0.24);
  const flip = ((hash >>> 26) & 1) === 1 ? -1 : 1;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(tilt);
  ctx.scale(flip, 1);
  ctx.globalAlpha = 0.78;

  if (type === 'dirt') {
    const kind = (hash >>> 8) % 9;
    if (kind === 0) {
      // Discarded glass bottle buried in cemetery dirt
      ctx.fillStyle = '#2d6a4f';
      ctx.beginPath();
      ctx.roundRect(-7, -3.5, 9, 7, 2);
      ctx.fill();
      ctx.fillRect(2, -1.8, 5, 3.6);
      ctx.strokeStyle = '#1b4332';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-7, -3.5, 9, 7);
      ctx.fillStyle = 'rgba(183, 228, 199, 0.45)';
      ctx.fillRect(-5, -2.2, 5, 1.4);
    } else if (kind === 1) {
      // Crushed rusty tin can
      ctx.fillStyle = '#7c7f85';
      ctx.beginPath();
      ctx.roundRect(-6, -4, 12, 8, 1.5);
      ctx.fill();
      ctx.fillStyle = '#9a4c25';
      ctx.fillRect(-3, -3.5, 5, 3);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.lineTo(-2, 4);
      ctx.moveTo(2, -4);
      ctx.lineTo(2, 4);
      ctx.stroke();
    } else if (kind === 2) {
      // Weathered cemetery femur bone
      ctx.fillStyle = '#c8bfa8';
      ctx.strokeStyle = '#5c5243';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-7, -1.8, 14, 3.6, 1.2);
      ctx.fill();
      ctx.stroke();
      for (const [bx, by] of [[-7, -2], [-7, 2], [7, -2], [7, 2]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 3) {
      // Partial weathered skull poking from loam
      ctx.fillStyle = '#bfb69f';
      ctx.beginPath();
      ctx.arc(0, -1, 6, Math.PI * 0.9, Math.PI * 2.1);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a4033';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#33261d';
      ctx.beginPath();
      ctx.arc(-2.2, 0.2, 1.4, 0, Math.PI * 2);
      ctx.arc(2.2, 0.2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 4) {
      // Bent rusted coffin nail / boot-scrap trash
      ctx.strokeStyle = '#9a4923';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.lineTo(0, -1);
      ctx.lineTo(7, 1.5);
      ctx.stroke();
      ctx.fillStyle = '#6e3216';
      ctx.fillRect(-8.5, -0.5, 2.5, 5);
    } else if (kind === 5) {
      // Crumpled dirty résumé scrap
      drawBuriedResume(ctx, '#6b5e4c');
    } else if (kind === 6) {
      // Unlucky rival digger skull wearing a flat cap + snapped shovel handle
      ctx.fillStyle = '#bfb69f';
      ctx.beginPath();
      ctx.arc(-1, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c3a21';
      ctx.beginPath();
      ctx.ellipse(-1, -4.5, 6.2, 2.4, 0.15, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6e3b1c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, 5);
      ctx.lineTo(8, -4);
      ctx.stroke();
    } else if (kind === 7) {
      // Weathered 90s floppy disk
      ctx.fillStyle = '#3b4a62';
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3, -5.5, 6, 4);
    } else {
      // Lost garden gnome pointy cap shard in dirt
      ctx.fillStyle = '#8f3a36';
      ctx.beginPath();
      ctx.moveTo(-5.5, 4);
      ctx.lineTo(0, -6.5);
      ctx.lineTo(5.5, 4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'clay') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Broken terracotta urn / pottery shard
      ctx.fillStyle = '#c96f4b';
      ctx.beginPath();
      ctx.moveTo(-7, -3);
      ctx.lineTo(6, -5);
      ctx.lineTo(4, 5);
      ctx.lineTo(-5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5c2411';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.strokeStyle = '#e7b59a';
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(0, 1);
      ctx.lineTo(3, -1.5);
      ctx.stroke();
    } else if (kind === 1) {
      // Corroded iron wrench / hardware scrap
      ctx.strokeStyle = '#8b4122';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();
      ctx.fillStyle = '#573022';
      ctx.beginPath();
      ctx.arc(6.5, 0, 3.2, 0.5, Math.PI * 1.75);
      ctx.fill();
    } else if (kind === 2) {
      // Fossilized ammonite whorl in clay
      ctx.strokeStyle = '#d6bfa9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.8, 0.4, 2.6, 0.3, Math.PI * 1.9);
      ctx.stroke();
    } else if (kind === 3) {
      // Small clay-stained rib bone fragment
      ctx.strokeStyle = '#d4c3ad';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(0, -5, 7, 2);
      ctx.stroke();
    } else if (kind === 4) {
      drawBuriedResume(ctx, '#6b4226');
    } else if (kind === 5) {
      // Bent faded yellow utility tag
      ctx.fillStyle = '#a88732';
      ctx.fillRect(-7, -3.5, 14, 7);
      ctx.fillStyle = '#3f2e10';
      ctx.fillRect(-4.5, -1, 9, 2);
    } else {
      // Digger skull tucked beside tiny tipped moonshine bottle
      ctx.fillStyle = '#c4b8a4';
      ctx.beginPath();
      ctx.arc(-3, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2d6a4f';
      ctx.fillRect(3, -3, 5, 7);
    }
  } else if (type === 'ruin_stone') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Etched golden sun/eye glyph inlay
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 1) {
      // Cracked gilded terracotta temple jar shard
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(4, -5);
      ctx.lineTo(6, 4);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (kind === 2) {
      // Step-carved turquoise/gold idol silhouette
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(-4, -6, 8, 12);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-2, -4, 4, 2);
      ctx.fillRect(-1, 1, 2, 3);
    } else if (kind === 3) {
      // Deadpan grumpy temple stone face carving
      ctx.fillStyle = '#5a4a36';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.fillStyle = '#292017';
      ctx.fillRect(-4, -3, 3, 1.5);
      ctx.fillRect(1, -3, 3, 1.5);
      ctx.fillRect(-3, 2, 6, 1.5);
    } else if (kind === 4) {
      // Faint Vesuvius ash-cast miniature figure carved into stone
      ctx.fillStyle = '#8b847a';
      ctx.beginPath();
      ctx.arc(-5, -3.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b847a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(1, 3);
      ctx.lineTo(5, 0);
      ctx.lineTo(8, 4);
      ctx.stroke();
    } else if (kind === 5) {
      // Carved priest bowing toward glowing cyan shroom dot
      ctx.strokeStyle = '#a18046';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-4, -2, 1.8, 0, Math.PI * 2);
      ctx.moveTo(-4, 0);
      ctx.lineTo(-4, 5);
      ctx.moveTo(-4, 1);
      ctx.lineTo(1, -2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.72)';
      ctx.beginPath();
      ctx.arc(4, -2, 3, Math.PI, 0);
      ctx.fill();
    } else {
      // Skull tightly ringed by tiny missed darts etched into wall
      ctx.fillStyle = '#8c7d65';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#473c2d';
      ctx.lineWidth = 1.2;
      for (const [dx, dy] of [[-7, -4], [7, -4], [-7, 4], [7, 4]] as const) {
        ctx.beginPath();
        ctx.moveTo(dx - 2, dy);
        ctx.lineTo(dx + 2, dy);
        ctx.stroke();
      }
    }
  } else if (type === 'moss_earth') {
    const kind = (hash >>> 8) % 6;
    if (kind === 0) {
      // Bioluminescent cyan-emerald crystal cluster
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 1;
      for (const [dx, h, w] of [[-3.5, 8, 3.5], [0, 11, 4.2], [3.5, 7, 3.2]]) {
        ctx.beginPath();
        ctx.moveTo(dx - w / 2, 4);
        ctx.lineTo(dx, 4 - h);
        ctx.lineTo(dx + w / 2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 1) {
      // Coiled prehistoric glowing fern fossil
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 1.75);
      ctx.stroke();
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.arc(2.5, -2.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 2) {
      // Bioluminescent moss nodule
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 3) {
      // Tiny prehistoric frog trapped in amber pocket
      ctx.fillStyle = '#b46209';
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 4) {
      // Tiny mossy Moai statue head with shades
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -6, 8, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4, -3, 3.5, 2.2);
      ctx.fillRect(0.5, -3, 3.5, 2.2);
    } else {
      // Tiny dinosaur skull wearing wire specs
      ctx.fillStyle = '#a8a29e';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-2, -5);
      ctx.lineTo(7, -2);
      ctx.lineTo(5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-1, -1, 2.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (type === 'hellstone') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Glowing molten ember fissure pocket
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(0, 1);
      ctx.lineTo(6, -3);
      ctx.moveTo(0, 1);
      ctx.lineTo(2, 6);
      ctx.stroke();
    } else if (kind === 1) {
      // Charred infernal obsidian shard
      ctx.fillStyle = '#1f0808';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(5, 3);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 2) {
      // Scorched brimstone sulfur nodule
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(-2, 0, 2.4, 0, Math.PI * 2);
      ctx.arc(3, 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 3 || kind === 4) {
      // Subtle glowing chalk/brimstone pentagram etched discreetly into hellstone
      ctx.strokeStyle = 'rgba(220, 75, 65, 0.62)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      for (let i = 0; i <= 5; i++) {
        const ang = -Math.PI / 2 + (((i * 2) % 5) * Math.PI * 2) / 5;
        const px = Math.cos(ang) * 5.2;
        const py = Math.sin(ang) * 5.2;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (kind === 5) {
      // Faint chalk Hell-torment sketch: tiny imp with pitchfork beside pot
      ctx.fillStyle = 'rgba(220, 68, 55, 0.65)';
      ctx.beginPath();
      ctx.arc(-4, -2, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(-1, -4);
      ctx.stroke();
      ctx.fillStyle = '#1f0808';
      ctx.beginPath();
      ctx.arc(4, 1, 3.8, 0, Math.PI);
      ctx.fill();
    } else {
      // Tiny scorched pitchfork prongs / broken horn
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(5, 0);
      ctx.moveTo(2, -3);
      ctx.lineTo(6, -3);
      ctx.moveTo(2, 3);
      ctx.lineTo(6, 3);
      ctx.stroke();
    }
  } else if (type === 'flesh_mass') {
    const kind = (hash >>> 8) % 5;
    if (kind === 0) {
      // Embedded crooked human molar cluster poking through raw meat
      ctx.fillStyle = '#e7e5e4';
      ctx.strokeStyle = '#3f0b17';
      ctx.lineWidth = 1;
      for (const [tx, ty, w, h] of [[-5, -2, 3.6, 5], [-0.5, -3, 4, 5.8], [4, -1.5, 3.5, 4.8]]) {
        ctx.beginPath();
        ctx.roundRect(tx, ty, w, h, 1.2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(136, 19, 55, 0.72)';
      ctx.fillRect(-6, 1.5, 14, 3);
    } else if (kind === 1) {
      // Knotted pale tendon / ligament sinew bundle
      ctx.strokeStyle = '#e2a3ad';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7, -3);
      ctx.quadraticCurveTo(0, 2, 7, -2);
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(1, -2, 7, 3);
      ctx.stroke();
    } else if (kind === 2) {
      // Dark coagulated venous knot / blood vessel fork
      ctx.strokeStyle = '#3b0714';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(0, 0);
      ctx.lineTo(6, -5);
      ctx.moveTo(0, 0);
      ctx.lineTo(6, 5);
      ctx.stroke();
    } else if (kind === 3) {
      // Pale cartilage ring / rib fragment embedded in tissue
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0.2, Math.PI * 1.45);
      ctx.stroke();
    } else {
      // Glistening adipose fat globules in crimson meat
      ctx.fillStyle = 'rgba(253, 224, 171, 0.55)';
      ctx.beginPath();
      ctx.arc(-3, -1, 3.2, 0, Math.PI * 2);
      ctx.arc(3.5, 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'station_alloy') {
    const kind = (hash >>> 8) % 4;
    if (kind === 0) {
      // Recessed clinical bio-coolant vial plate
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(-2.5, -4, 5, 8);
    } else if (kind === 1) {
      // Precision horizontal cable conduit bracket
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, -2);
      ctx.lineTo(7, -2);
      ctx.moveTo(-7, 2);
      ctx.lineTo(7, 2);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-1.5, -3.5, 3, 7);
    } else if (kind === 2) {
      // Sterile biometric scanner / keypad emblem
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-5, -4.5, 10, 9);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(-3.5, -2.5, 4, 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(1.5, -2.5, 2, 5);
    } else {
      // Recessed hex-bolt access hatch
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3, -3, 2, 2);
      ctx.fillRect(1, 1, 2, 2);
    }
  } else {
    // Rock & deeper ancient strata relics / fossils
    const deepZone = r >= 150;
    const kind = (hash >>> 8) % (deepZone ? 10 : 8);
    if (kind === 0) {
      // Skull fossil pressed into stone
      ctx.fillStyle = '#9aa5b5';
      ctx.beginPath();
      ctx.arc(0, -1, 6.2, Math.PI * 0.85, Math.PI * 2.15);
      ctx.lineTo(4.2, 5);
      ctx.lineTo(-4.2, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#27303f';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#27303f';
      ctx.beginPath();
      ctx.arc(-2.2, 0, 1.5, 0, Math.PI * 2);
      ctx.arc(2.2, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2.5, 3, 1, 2);
      ctx.fillRect(0, 3, 1, 2);
      ctx.fillRect(2, 3, 1, 2);
    } else if (kind === 1) {
      // Ribcage / trilobite fossil imprint
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      for (const ry of [-4, -1, 2, 5]) {
        ctx.moveTo(-5.5, ry + 1.2);
        ctx.quadraticCurveTo(0, ry - 1.5, 5.5, ry + 1.2);
      }
      ctx.stroke();
    } else if (kind === 2) {
      // Ancient ammonite fossil spiral
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.6, 0.4, 2.5, 0.4, Math.PI * 1.9);
      ctx.stroke();
    } else if (kind === 3) {
      // Rusty iron piton / crypt wall spike
      ctx.fillStyle = '#8b4524';
      ctx.beginPath();
      ctx.moveTo(-7, -2);
      ctx.lineTo(7, 0);
      ctx.lineTo(-7, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#472110';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-6, 0.2, 2.6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 4) {
      // Tarnished ancient bronze/verdigris relic (broken skeleton key or idol tablet)
      ctx.strokeStyle = '#6f8776';
      ctx.fillStyle = '#6b5f47';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-4.5, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1.3, 0);
      ctx.lineTo(7, 0);
      ctx.moveTo(4, 0);
      ctx.lineTo(4, 3);
      ctx.moveTo(6.5, 0);
      ctx.lineTo(6.5, 2.5);
      ctx.stroke();
    } else if (kind === 5) {
      // Muted deep-cavern mineral crystal shards (cool slate-teal so distinct from gold/flares)
      ctx.fillStyle = '#5b8a99';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (const [dx, h, w] of [[-3.5, 7, 3.5], [0, 9.5, 4], [3.5, 6, 3.2]]) {
        ctx.beginPath();
        ctx.moveTo(dx - w / 2, 4);
        ctx.lineTo(dx, 4 - h);
        ctx.lineTo(dx + w / 2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 6) {
      drawBuriedResume(ctx, '#475569');
    } else if (kind === 7) {
      // Tiny crowned rat fossil relief in crypt stone
      ctx.fillStyle = '#737d8c';
      ctx.beginPath();
      ctx.ellipse(-1, 1, 5, 3.2, 0, 0, Math.PI * 2);
      ctx.arc(3.5, -0.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a17f28';
      ctx.fillRect(2, -4.5, 3, 2);
    } else if (kind === 8) {
      // Indestructible retro Nokia brick phone wedged in deep rock
      ctx.fillStyle = '#364152';
      ctx.fillRect(-4, -7, 8, 14);
      ctx.fillStyle = '#658c38';
      ctx.fillRect(-2.5, -5, 5, 4);
    } else {
      // Fallen chess king & pawn silhouette fossilized in stone
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-5, -2, 3, 5);
      ctx.fillRect(1, 0, 5, 3);
    }
  }

  ctx.restore();
  void s;
}

export function drawEarthSurfacePattern(
  ctx: CanvasRenderingContext2D,
  type: EarthTileType,
  variant: number,
  r: number,
  c: number,
  x: number,
  y: number,
  s: number,
  includeRelics = true
): void {
  const hash = tileVisualHash(r, c, variant);
  const style = hash % 4;

  if (type === 'dirt') {
    if (style === 0) {
      ctx.fillStyle = '#3a2213';
      for (let i = 0; i < 4; i++) {
        const cx = x + 11 + (((hash >>> (i * 4)) + i * 13) % (s - 22));
        const cy = y + 12 + (((hash >>> (i * 4 + 2)) + i * 17) % (s - 22));
        ctx.beginPath();
        ctx.ellipse(cx, cy, 4.2, 2.8, 0.35 * i, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style === 1) {
      // Diagonal loam strata streaks & pebble pair
      ctx.fillStyle = 'rgba(46, 26, 14, 0.72)';
      ctx.fillRect(x + 8, y + 15, 20, 3);
      ctx.fillRect(x + 22, y + 33, 21, 3);
      ctx.fillStyle = '#6c472d';
      ctx.beginPath();
      ctx.arc(x + 15, y + 36, 2.4, 0, Math.PI * 2);
      ctx.arc(x + 37, y + 14, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 2) {
      // Fine gritty humus speckles & clod pocket
      ctx.fillStyle = '#341d10';
      ctx.beginPath();
      ctx.ellipse(x + 26, y + 26, 6.5, 4, (hash % 3) * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b462c';
      for (let i = 0; i < 5; i++) {
        const sx = x + 10 + (((hash >>> (i * 3)) + i * 11) % (s - 20));
        const sy = y + 10 + (((hash >>> (i * 3 + 5)) + i * 9) % (s - 20));
        ctx.fillRect(sx, sy, 2.5, 2);
      }
    } else {
      // Soil grit + tiny hair rootlet curl
      ctx.fillStyle = '#3a2213';
      ctx.beginPath();
      ctx.ellipse(x + 16, y + 17, 4, 2.6, 0.5, 0, Math.PI * 2);
      ctx.ellipse(x + 35, y + 36, 4.5, 2.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4022';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 34);
      ctx.quadraticCurveTo(x + 22, y + 29, x + 28, y + 38);
      ctx.stroke();
    }

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'dirt', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'clay') {
    if (style === 0) {
      ctx.fillStyle = '#b85b38';
      ctx.fillRect(x, y + 12, s, 5);
      ctx.fillStyle = '#702b14';
      ctx.fillRect(x, y + 31, s, 6);
    } else if (style === 1) {
      // Tilted iron-ochre clay veins
      ctx.fillStyle = '#b85b38';
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x + s, y + 18);
      ctx.lineTo(x + s, y + 23);
      ctx.lineTo(x, y + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6a2812';
      ctx.beginPath();
      ctx.moveTo(x, y + 34);
      ctx.lineTo(x + s, y + 28);
      ctx.lineTo(x + s, y + 33);
      ctx.lineTo(x, y + 39);
      ctx.closePath();
      ctx.fill();
    } else if (style === 2) {
      // Thin terraced silt bands + ochre nodules
      ctx.fillStyle = '#752e16';
      ctx.fillRect(x, y + 18, s, 4);
      ctx.fillRect(x, y + 40, s, 4);
      ctx.fillStyle = '#c46c44';
      ctx.beginPath();
      ctx.ellipse(x + 16, y + 11, 5, 2.4, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 36, y + 30, 6, 2.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Mottled terracotta pockets
      ctx.fillStyle = '#ab4d2b';
      ctx.fillRect(x, y + 24, s, 6);
      ctx.fillStyle = '#682712';
      ctx.beginPath();
      ctx.ellipse(x + 20, y + 13, 8, 3, -0.15, 0, Math.PI * 2);
      ctx.ellipse(x + 33, y + 40, 9, 3, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'clay', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'ruin_stone') {
    // Temple ashlar joints, sandstone strata & faint gilt inlay lines
    ctx.strokeStyle = '#3b2b11';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 18 + (style % 2) * 4);
    ctx.lineTo(x + s - 4, y + 18 + (style % 2) * 4);
    ctx.moveTo(x + 26 + ((hash >>> 3) % 10) - 5, y + 4);
    ctx.lineTo(x + 26 + ((hash >>> 3) % 10) - 5, y + 18 + (style % 2) * 4);
    ctx.stroke();

    ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
    if (style % 2 === 0) {
      ctx.fillRect(x + 10, y + 29, 14, 3);
      ctx.fillRect(x + 30, y + 10, 10, 2.5);
    } else {
      ctx.fillRect(x + 14, y + 34, 20, 2.5);
    }
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'ruin_stone', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'moss_earth') {
    // Lush subterranean moss clumps & bioluminescent cyan flecks
    ctx.fillStyle = 'rgba(13, 148, 136, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x + 18, y + 16, 8, 3.5, 0.2 * style, 0, Math.PI * 2);
    ctx.ellipse(x + 35, y + 36, 7.5, 3, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(94, 234, 212, 0.45)';
    for (let i = 0; i < 4; i++) {
      const fx = x + 10 + (((hash >>> (i * 4)) + i * 11) % (s - 20));
      const fy = y + 10 + (((hash >>> (i * 4 + 3)) + i * 13) % (s - 20));
      ctx.fillRect(fx, fy, 2.5, 2.5);
    }
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'moss_earth', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'hellstone') {
    // Charred crimson netherrack cracks & faint magma veins
    ctx.fillStyle = '#290707';
    ctx.fillRect(x + 6, y + 13 + style * 3, s - 14, 5);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 9, y + 32);
    ctx.lineTo(x + 24, y + 27);
    ctx.lineTo(x + 41, y + 36);
    ctx.stroke();
    ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
    ctx.fillRect(x + 14 + (hash % 16), y + 18, 3, 2);
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'hellstone', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'flesh_mass') {
    // Striated muscle fibers, glistening fat marbling, and dark capillary veins
    ctx.strokeStyle = 'rgba(209, 108, 128, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (style % 2 === 0) {
      ctx.moveTo(x + 4, y + 12);
      ctx.quadraticCurveTo(x + s * 0.5, y + 7, x + s - 4, y + 15);
      ctx.moveTo(x + 5, y + 32);
      ctx.quadraticCurveTo(x + s * 0.5, y + 27, x + s - 5, y + 35);
    } else {
      ctx.moveTo(x + 6, y + 19);
      ctx.quadraticCurveTo(x + s * 0.5, y + 25, x + s - 5, y + 17);
      ctx.moveTo(x + 4, y + 38);
      ctx.quadraticCurveTo(x + s * 0.5, y + 43, x + s - 4, y + 36);
    }
    ctx.stroke();

    // Dark branching veins
    ctx.strokeStyle = 'rgba(43, 7, 17, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 10 + (hash % 12), y + 6);
    ctx.lineTo(x + 22, y + 23);
    ctx.lineTo(x + 16 + ((hash >>> 3) % 16), y + s - 7);
    ctx.moveTo(x + 22, y + 23);
    ctx.lineTo(x + s - 8, y + 20);
    ctx.stroke();

    // Wet pink/amber marbling highlight specks
    ctx.fillStyle = 'rgba(244, 175, 188, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 14 + (hash % 18), y + 15 + ((hash >>> 4) % 16), 4.5, 2.2, 0.3, 0, Math.PI * 2);
    ctx.fill();

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'flesh_mass', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'station_alloy') {
    // Crisp clinical metallic bulkhead panel seams, brushed steel highlight & LED indicator
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 3.5, y + 3.5, s - 7, s - 7);

    // Subtle top/left surgical-steel bevel sheen
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.fillRect(x + 4, y + 4, s - 8, 3);
    ctx.fillRect(x + 4, y + 4, 2.5, s - 8);

    // Modular panel seam split & corner rivets
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (style % 2 === 0) {
      ctx.moveTo(x + 4, y + s * 0.5);
      ctx.lineTo(x + s - 4, y + s * 0.5);
    } else {
      ctx.moveTo(x + s * 0.5, y + 4);
      ctx.lineTo(x + s * 0.5, y + s - 4);
    }
    ctx.stroke();

    // Corner hex bolts
    ctx.fillStyle = '#94a3b8';
    for (const [bx, by] of [[7, 7], [s - 9, 7], [7, s - 9], [s - 9, s - 9]]) {
      ctx.fillRect(x + bx, y + by, 2, 2);
    }

    // Tiny clinical cyan/mint LED status pip
    ctx.fillStyle = (hash >>> 3) % 4 === 0 ? '#34d399' : '#38bdf8';
    ctx.fillRect(x + s - 12, y + 7, 3, 2);

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'station_alloy', r, hash, x, y, s);
    }
    return;
  }

  // Rock variations: varied slate facets, granite planes & fractures
  if (style === 0) {
    ctx.fillStyle = '#6b788c';
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 4);
    ctx.lineTo(x + s - 8, y + 5);
    ctx.lineTo(x + s * 0.62, y + s * 0.36);
    ctx.lineTo(x + s * 0.25, y + s * 0.32);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#272e3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 26);
    ctx.lineTo(x + 27, y + 31);
    ctx.lineTo(x + 39, y + 22);
    ctx.stroke();
  } else if (style === 1) {
    // Diagonal split granite ledge + Y-fracture
    ctx.fillStyle = '#5e6b7f';
    ctx.beginPath();
    ctx.moveTo(x + s - 6, y + 6);
    ctx.lineTo(x + s - 4, y + 28);
    ctx.lineTo(x + 20, y + 24);
    ctx.lineTo(x + 14, y + 9);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#232935';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 14);
    ctx.lineTo(x + 24, y + 28);
    ctx.lineTo(x + 20, y + s - 8);
    ctx.moveTo(x + 24, y + 28);
    ctx.lineTo(x + 41, y + 38);
    ctx.stroke();
  } else if (style === 2) {
    // Stratified horizontal slate ledges + mica flecks
    ctx.fillStyle = '#647287';
    ctx.fillRect(x + 6, y + 9, s - 14, 9);
    ctx.fillStyle = '#333b48';
    ctx.fillRect(x + 10, y + 31, s - 16, 8);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 14, y + 22, 3, 2);
    ctx.fillRect(x + 36, y + 15, 2.5, 2);
  } else {
    // Angular lower quarry facet & stepped crack
    ctx.fillStyle = '#5c687a';
    ctx.beginPath();
    ctx.moveTo(x + 10, y + s - 7);
    ctx.lineTo(x + 18, y + 25);
    ctx.lineTo(x + 40, y + 30);
    ctx.lineTo(x + 42, y + s - 6);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#272e3a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + 14, y + 12);
    ctx.lineTo(x + 28, y + 16);
    ctx.lineTo(x + 33, y + 26);
    ctx.stroke();
  }

  if (includeRelics) {
    drawTerrainInclusion(ctx, 'rock', r, hash, x, y, s);
  }
}
