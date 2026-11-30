import type { CauseOfEnd, StratumId } from './types';

export const GRID_COLS = 9;
export const TILE_SIZE = 52;
export const SUB_RES = 4;
export const SUB_SIZE = TILE_SIZE / SUB_RES; // 13px
export const SUB_FULL_MASK = 0xffff;
export const BRUSH_RADIUS = 28;
export const POWER_BRUSH_RADIUS = 35;
export const SWEEP_RADIUS = 38;
export const POWER_SWEEP_RADIUS = 45;
export const SHOVEL_REACH = 36;
export const MAX_POINTER_RANGE = 112;
export const WALL_WIDTH = 46;
export const CANVAS_WIDTH = GRID_COLS * TILE_SIZE + WALL_WIDTH * 2; // 560
export const CANVAS_HEIGHT = 720;

export const METERS_PER_ROW = 1;
export const SURFACE_GROUND_ROW = 3;
export const MOB_ALERT_DEPTH_METERS = 7;
export const CHECKPOINT_INTERVAL_ROWS = 150; // 150m, 300m, 450m...

export const PLAYER_WIDTH = 28;
export const PLAYER_HEIGHT = 36;
export const GRAVITY = 1280;
export const MAX_FALL_SPEED = 560;
export const MOVE_SPEED = 245;
export const JUMP_VELOCITY = -470;
export const DIG_COOLDOWN = 0.145;
export const POWER_DIG_COOLDOWN = 0.24;

export const STRATA_CONFIG: Record<
  StratumId,
  {
    label: string;
    minDepth: number;
    bgTop: string;
    bgBottom: string;
    wallColor: string;
    ambientDarkness: number;
  }
> = {
  topsoil: {
    label: 'Graveyard Loam',
    minDepth: 0,
    bgTop: '#161311',
    bgBottom: '#211913',
    wallColor: '#120e0b',
    ambientDarkness: 0.25,
  },
  clay_mains: {
    label: 'Clay & Utility Mains',
    minDepth: 60,
    bgTop: '#1b1410',
    bgBottom: '#281812',
    wallColor: '#140d0a',
    ambientDarkness: 0.35,
  },
  crypts: {
    label: 'Forgotten Crypts',
    minDepth: 150,
    bgTop: '#12151c',
    bgBottom: '#181e29',
    wallColor: '#0d1016',
    ambientDarkness: 0.45,
  },
  bedrock: {
    label: 'Deep Smuggler Bedrock',
    minDepth: 260,
    bgTop: '#0d0e14',
    bgBottom: '#14121d',
    wallColor: '#09090e',
    ambientDarkness: 0.55,
  },
};

export function getStratumForDepth(depthMeters: number): StratumId {
  if (depthMeters >= 260) return 'bedrock';
  if (depthMeters >= 150) return 'crypts';
  if (depthMeters >= 60) return 'clay_mains';
  return 'topsoil';
}

export const CAUSE_LABELS: Record<CauseOfEnd, { title: string; quip: string }> = {
  spotlight: {
    title: 'Caught in the Spotlight',
    quip: '"Hold it right there, old-timer. Nobody walks out on a grave."',
  },
  cave_in: {
    title: 'Buried by Cave-In',
    quip: 'The graveyard dirt finally settled its tab.',
  },
  steam_pipe: {
    title: 'Scalded by Utility Main',
    quip: 'City maintenance never did mark that high-pressure steam line.',
  },
  dynamite: {
    title: 'Blasted by Smuggler Dynamite',
    quip: 'Too close to the fuse. Thirty years of digging, zero years in demolition.',
  },
  falling_rubble: {
    title: 'Crushed by Loose Gravel',
    quip: 'Never stand under gravel when you pull the plug.',
  },
  escaped: {
    title: 'Clean Getaway!',
    quip: 'Out through the drain tunnel while the boys upstairs are still staring into a hole.',
  },
};
