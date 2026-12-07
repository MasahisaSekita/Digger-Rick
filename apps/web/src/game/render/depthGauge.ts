import {
  CHECKPOINT_INTERVAL_ROWS,
  DEPTH_BAR_WIDTH,
  PLAYER_HEIGHT,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  getStratumForDepth,
} from '../constants';
import type { RenderState, StratumId, ZoneSegment } from '../types';
import { getViewHeight } from './canvasUtils';

const DEPTH_GAUGE_THEMES: Record<
  'surface' | StratumId,
  {
    bgLeft: string;
    bgRight: string;
    accent: string;
    accentSoft: string;
    headerBg: string;
    headerText: string;
    majorTick: string;
    majorText: string;
    minorTick: string;
    seamColor: string;
  }
> = {
  surface: {
    bgLeft: 'rgba(9, 13, 24, 0.94)',
    bgRight: 'rgba(15, 22, 38, 0.86)',
    accent: '#475569',
    accentSoft: 'rgba(148, 163, 184, 0.25)',
    headerBg: 'rgba(15, 23, 42, 0.96)',
    headerText: '#cbd5e1',
    majorTick: '#64748b',
    majorText: '#94a3b8',
    minorTick: 'rgba(100, 116, 139, 0.45)',
    seamColor: '#64748b',
  },
  topsoil: {
    bgLeft: 'rgba(30, 19, 12, 0.95)',
    bgRight: 'rgba(50, 31, 19, 0.88)',
    accent: '#9a5b32',
    accentSoft: 'rgba(154, 91, 50, 0.34)',
    headerBg: 'rgba(36, 22, 13, 0.97)',
    headerText: '#e6b88a',
    majorTick: '#a16236',
    majorText: '#d6b08c',
    minorTick: 'rgba(180, 132, 92, 0.42)',
    seamColor: '#b46936',
  },
  clay_mains: {
    bgLeft: 'rgba(46, 18, 10, 0.95)',
    bgRight: 'rgba(74, 29, 16, 0.88)',
    accent: '#c85a32',
    accentSoft: 'rgba(200, 90, 50, 0.34)',
    headerBg: 'rgba(52, 20, 11, 0.97)',
    headerText: '#f4a987',
    majorTick: '#c25934',
    majorText: '#ebb093',
    minorTick: 'rgba(217, 132, 96, 0.42)',
    seamColor: '#ea7c4e',
  },
  crypts: {
    bgLeft: 'rgba(14, 21, 33, 0.95)',
    bgRight: 'rgba(25, 36, 54, 0.89)',
    accent: '#64748b',
    accentSoft: 'rgba(148, 163, 184, 0.32)',
    headerBg: 'rgba(17, 25, 39, 0.97)',
    headerText: '#bfdbfe',
    majorTick: '#64748b',
    majorText: '#b6c9e0',
    minorTick: 'rgba(148, 163, 184, 0.4)',
    seamColor: '#94a3b8',
  },
  bedrock: {
    bgLeft: 'rgba(14, 10, 24, 0.96)',
    bgRight: 'rgba(28, 19, 46, 0.9)',
    accent: '#7c3aed',
    accentSoft: 'rgba(139, 92, 246, 0.35)',
    headerBg: 'rgba(18, 12, 31, 0.97)',
    headerText: '#d8b4fe',
    majorTick: '#7c3aed',
    majorText: '#c4b5fd',
    minorTick: 'rgba(167, 139, 250, 0.42)',
    seamColor: '#a855f7',
  },
  ancient_ruins: {
    bgLeft: 'rgba(28, 20, 8, 0.96)',
    bgRight: 'rgba(54, 38, 14, 0.9)',
    accent: '#ca8a04',
    accentSoft: 'rgba(234, 179, 8, 0.36)',
    headerBg: 'rgba(34, 24, 9, 0.97)',
    headerText: '#fde047',
    majorTick: '#eab308',
    majorText: '#fde68a',
    minorTick: 'rgba(250, 204, 21, 0.42)',
    seamColor: '#facc15',
  },
  hollow_earth: {
    bgLeft: 'rgba(6, 26, 28, 0.95)',
    bgRight: 'rgba(12, 48, 50, 0.89)',
    accent: '#14b8a6',
    accentSoft: 'rgba(45, 212, 191, 0.36)',
    headerBg: 'rgba(7, 32, 34, 0.97)',
    headerText: '#5eead4',
    majorTick: '#2dd4bf',
    majorText: '#99f6e4',
    minorTick: 'rgba(94, 234, 212, 0.42)',
    seamColor: '#2dd4bf',
  },
  infernal_core: {
    bgLeft: 'rgba(28, 7, 7, 0.96)',
    bgRight: 'rgba(56, 13, 12, 0.9)',
    accent: '#dc2626',
    accentSoft: 'rgba(248, 113, 113, 0.38)',
    headerBg: 'rgba(36, 9, 9, 0.97)',
    headerText: '#fca5a5',
    majorTick: '#ef4444',
    majorText: '#fecaca',
    minorTick: 'rgba(248, 113, 113, 0.42)',
    seamColor: '#f97316',
  },
  flesh_abyss: {
    bgLeft: 'rgba(31, 7, 15, 0.96)',
    bgRight: 'rgba(61, 13, 27, 0.9)',
    accent: '#e11d48',
    accentSoft: 'rgba(251, 113, 133, 0.36)',
    headerBg: 'rgba(40, 8, 18, 0.97)',
    headerText: '#fda4af',
    majorTick: '#f43f5e',
    majorText: '#fecdd3',
    minorTick: 'rgba(253, 164, 175, 0.42)',
    seamColor: '#a3e635',
  },
  alien_station: {
    bgLeft: 'rgba(6, 20, 29, 0.96)',
    bgRight: 'rgba(12, 36, 51, 0.9)',
    accent: '#0ea5e9',
    accentSoft: 'rgba(56, 189, 248, 0.34)',
    headerBg: 'rgba(8, 25, 36, 0.97)',
    headerText: '#7dd3fc',
    majorTick: '#38bdf8',
    majorText: '#bae6fd',
    minorTick: 'rgba(125, 211, 252, 0.42)',
    seamColor: '#22d3ee',
  },
};

const FALLBACK_DEPTH_SEGMENTS: readonly ZoneSegment[] = [
  { id: 'topsoil', minDepth: 0, maxDepth: 60 },
  { id: 'clay_mains', minDepth: 60, maxDepth: 160 },
  { id: 'crypts', minDepth: 160, maxDepth: 300 },
  { id: 'bedrock', minDepth: 300, maxDepth: 460 },
  { id: 'ancient_ruins', minDepth: 460, maxDepth: 660 },
  { id: 'hollow_earth', minDepth: 660, maxDepth: 880 },
  { id: 'infernal_core', minDepth: 880, maxDepth: 1080 },
  { id: 'flesh_abyss', minDepth: 1080, maxDepth: 1280 },
  { id: 'alien_station', minDepth: 1280, maxDepth: 100000 },
];

const DEPTH_GAUGE_GRAD_CACHE = new WeakMap<
  CanvasRenderingContext2D,
  Map<string, CanvasGradient>
>();

function getDepthGaugeGradient(
  ctx: CanvasRenderingContext2D,
  id: keyof typeof DEPTH_GAUGE_THEMES,
  w: number
): CanvasGradient {
  let map = DEPTH_GAUGE_GRAD_CACHE.get(ctx);
  if (!map) {
    map = new Map();
    DEPTH_GAUGE_GRAD_CACHE.set(ctx, map);
  }
  const key = `${id}|${w}`;
  let grad = map.get(key);
  if (!grad) {
    const theme = DEPTH_GAUGE_THEMES[id];
    grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, theme.bgLeft);
    grad.addColorStop(1, theme.bgRight);
    map.set(key, grad);
  }
  return grad;
}

export function drawDepthGaugeFixture(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  const w = DEPTH_BAR_WIDTH;
  const zeroOffset = SURFACE_GROUND_ROW - 1;
  const currentStratum = getStratumForDepth(state.depthMeters, state.zoneSegments);
  const activeTheme = DEPTH_GAUGE_THEMES[currentStratum];

  ctx.save();

  // Base fallback rail fill
  ctx.fillStyle = activeTheme.bgLeft;
  ctx.fillRect(0, 0, w, vh);

  // Clip scrolling geological stratum bands & ticks strictly below the header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 25, w, vh - 25);
  ctx.clip();

  // Draw themed stratum bands aligned to dynamic seeded zoneSegments (including deep cycles)
  const depthToY = (m: number) => (m + zeroOffset) * TILE_SIZE - state.cameraY;
  const worldSegments =
    state.zoneSegments && state.zoneSegments.length > 0 ? state.zoneSegments : FALLBACK_DEPTH_SEGMENTS;
  const bands: Array<{
    id: keyof typeof DEPTH_GAUGE_THEMES;
    minM: number;
    maxM: number;
  }> = [{ id: 'surface', minM: -20, maxM: 0 }];
  for (let i = 0; i < worldSegments.length; i++) {
    const seg = worldSegments[i];
    bands.push({
      id: seg.id,
      minM: seg.minDepth,
      maxM: i === worldSegments.length - 1 ? Math.max(seg.maxDepth, 100000) : seg.maxDepth,
    });
  }

  for (const band of bands) {
    const rawTop = depthToY(band.minM);
    const rawBot = depthToY(band.maxM);
    const topY = Math.max(25, rawTop);
    const botY = Math.min(vh, rawBot);
    if (botY <= topY) continue;

    const theme = DEPTH_GAUGE_THEMES[band.id];
    ctx.fillStyle = getDepthGaugeGradient(ctx, band.id, w);
    ctx.fillRect(0, topY, w - 1, botY - topY);

    // Themed left edge accent stripe
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, topY, 3, botY - topY);

    // Subtle thematic texture detail along the left accent strip
    const patternStartM = Math.max(band.minM, Math.floor((state.cameraY / TILE_SIZE - zeroOffset) / 2) * 2);
    const patternEndM = Math.min(band.maxM, Math.ceil(((state.cameraY + vh) / TILE_SIZE - zeroOffset) / 2) * 2);
    if (band.id === 'topsoil') {
      ctx.fillStyle = 'rgba(20, 11, 6, 0.45)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m) + 12;
        if (py < topY || py > botY) continue;
        ctx.fillRect(5 + ((m * 7) % 10), py, 3, 2);
      }
    } else if (band.id === 'clay_mains') {
      ctx.fillStyle = '#fbbf24';
      for (let m = patternStartM; m <= patternEndM; m += 4) {
        const py = depthToY(m) + 6;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 2, 2);
      }
    } else if (band.id === 'crypts') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m);
        if (py < topY || py > botY) continue;
        ctx.fillRect(0, py, 4, 1.2);
      }
    } else if (band.id === 'bedrock') {
      ctx.fillStyle = 'rgba(196, 181, 253, 0.35)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 8;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0, py, 3, 1.5);
        ctx.fillRect(3, py + 2, 3, 1);
      }
    } else if (band.id === 'ancient_ruins') {
      // Gold rune notches along the left temple accent bar
      ctx.fillStyle = 'rgba(250, 204, 21, 0.68)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 6;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 3, 2);
        ctx.fillRect(4, py + 3, 2, 2);
      }
    } else if (band.id === 'hollow_earth') {
      // Glowing bioluminescent cyan spore dots along the gauge edge
      ctx.fillStyle = 'rgba(94, 234, 212, 0.75)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 10;
        if (py < topY || py > botY) continue;
        ctx.fillRect(4 + ((m * 5) % 9), py, 2, 2);
      }
    } else if (band.id === 'infernal_core') {
      // Glowing ember dashes along the scorched rail edge
      ctx.fillStyle = 'rgba(251, 146, 60, 0.78)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m) + 7;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 3.5, 1.6);
      }
    } else if (band.id === 'flesh_abyss') {
      // Neon-lime bile droplets & fleshy tendon notches along the abyss rail
      ctx.fillStyle = 'rgba(163, 230, 53, 0.72)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 9;
        if (py < topY || py > botY) continue;
        ctx.fillRect(4 + ((m * 5) % 8), py, 2, 2);
      }
    } else if (band.id === 'alien_station') {
      // Crisp cyan diagnostic LED ticks along the sterile station rail
      ctx.fillStyle = 'rgba(34, 211, 238, 0.78)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m) + 6;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 3.5, 1.5);
      }
    }

    // Crisp stratum transition divider line
    if (band.minM >= 0 && rawTop >= 25 && rawTop <= vh) {
      ctx.fillStyle = theme.seamColor;
      ctx.fillRect(0, rawTop - 1, w - 1, 2);
    }
  }

  // Subtle right hairline border + inner ruler spine tinted to active stratum
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(w - 6, 25, 1, vh - 25);

  const firstTick = Math.max(0, Math.floor((state.cameraY / TILE_SIZE - zeroOffset) / 5) * 5);
  const lastTick = Math.ceil(((state.cameraY + vh) / TILE_SIZE - zeroOffset) / 5) * 5;

  ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';

  for (let m = firstTick; m <= lastTick; m += 5) {
    const y = depthToY(m);
    if (y < 24 || y > vh + 10) continue;

    const tickTheme = DEPTH_GAUGE_THEMES[getStratumForDepth(m, state.zoneSegments)];
    const isCheckpoint = m > 0 && m % CHECKPOINT_INTERVAL_ROWS === 0;
    const isStratum = m > 0 && worldSegments.some((seg) => seg.minDepth === m);
    const isMajor = m % 10 === 0;

    if (isCheckpoint) {
      ctx.fillStyle = '#34d399';
      ctx.fillRect(w - 11, y - 1, 10, 2.5);
      ctx.fillText(`${m}m`, w - 13, y + 3.5);
    } else if (isMajor) {
      ctx.fillStyle = isStratum ? '#fbbf24' : tickTheme.majorTick;
      ctx.fillRect(w - 9, y - 0.5, 8, 1.5);
      ctx.fillStyle = isStratum ? '#fbbf24' : tickTheme.majorText;
      ctx.fillText(`${m}m`, w - 11, y + 3.5);
    } else {
      ctx.fillStyle = tickTheme.minorTick;
      ctx.fillRect(w - 6, y, 5, 1);
    }
  }

  // Personal Best record tick on the left depth rail
  if (state.bestDepthMeters >= 20) {
    const pbY = depthToY(state.bestDepthMeters);
    if (pbY >= 24 && pbY <= vh + 10) {
      ctx.fillStyle = state.passedBestDepth ? '#34d399' : '#facc15';
      ctx.fillRect(2, pbY - 1, w - 3, 2);
      ctx.font = 'bold 8px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('PB', w - 5, pbY - 3);
    }
  }

  // Mob hit-squad pursuit line marker on the depth gauge once alerted
  if (state.mobAlerted) {
    const cy = Math.max(29, Math.min(vh - 8, state.collapseY - state.cameraY));
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.fillRect(0, 25, w - 1, Math.max(0, cy - 25));
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, cy - 1.5, w - 1, 2.5);
  }

  // Live amber/gold pointer needle tracking Rick's exact depth on screen
  const playerScreenY = Math.max(
    30,
    Math.min(vh - 12, state.player.y + PLAYER_HEIGHT / 2 - state.cameraY)
  );
  ctx.fillStyle = state.goldRushTimer > 0 ? '#fde047' : '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(w - 1, playerScreenY);
  ctx.lineTo(w - 9, playerScreenY - 5);
  ctx.lineTo(w - 9, playerScreenY + 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Right outer rail edge border
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(w - 1, 0, 1, vh);

  // Top gauge header cap ("DEPTH") tinted to Rick's current stratum
  ctx.fillStyle = activeTheme.headerBg;
  ctx.fillRect(0, 0, w - 1, 24);
  ctx.fillStyle = activeTheme.accent;
  ctx.fillRect(0, 0, 3, 24);
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(0, 24, w - 1, 1);
  ctx.fillStyle = activeTheme.headerText;
  ctx.font = '800 8px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DEPTH', (w + 1) / 2, 15);

  ctx.restore();
}

