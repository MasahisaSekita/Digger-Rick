import { soundFx, type DigMaterial } from '../audio';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEPTH_BAR_WIDTH,
  GRID_COLS,
  METERS_PER_ROW,
  MOB_ALERT_DEPTH_METERS,
  MOB_BARKS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  STARTING_EXTRA_LIVES,
  STRATA_CONFIG,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { WorldGenerator, isSubCellSolid } from '../generator';
import { loadControlMode, loadGuestProfile } from '../storage';
import type {
  AimTarget,
  BoreBlastEffect,
  CauseOfEnd,
  ControlMode,
  CreatureGib,
  Critter,
  DeathSequence,
  Digworm,
  DiscardedTool,
  FallingPickup,
  FallingRubble,
  FlareBurst,
  FlareProjectile,
  FloatingText,
  GamePhase,
  GasCloudEffect,
  HudSnapshot,
  LifeBreakFx,
  LizardProjectile,
  MobBark,
  MobBarkTone,
  Particle,
  PickupTileType,
  PlayerState,
  RicochetBullet,
  RunStats,
  ShockArcEffect,
  Tile,
  TntBlastEffect,
} from '../types';

export interface ControlState {
  left: boolean;
  right: boolean;
  down: boolean;
  up: boolean;
  powerDig: boolean;
  escape: boolean;
}

export const MAX_CHAIN_DEPTH = 4;
export const MAX_PENDING_CHAIN_BLASTS = 6;
export const MAX_PARTICLES = 220;
export const MAX_CREATURE_GIBS = 70;
export const MAX_FLOATING_TEXTS = 18;
export const MAX_BLAST_EFFECTS = 14;
export const MAX_RICOCHET_BULLETS = 14;

export interface PendingChainBlast {
  row: number;
  col: number;
  kind: 'bore_bomb';
  timer: number;
  golden: boolean;
  chainDepth: number;
  dirRow: number;
  dirCol: number;
}

export interface EnginePointerState {
  active: boolean;
  canvasX: number;
  canvasY: number;
  down: boolean;
  powerQueued: boolean;
  moveImpulseTimer: number;
}

export interface EngineTouchStickState {
  active: boolean;
  pointerId: number;
  anchorX: number;
  anchorY: number;
  currentX: number;
  currentY: number;
  jumpTriggered: boolean;
}

export interface EngineState {
  currentRunId: string;
  currentRunToken: string | undefined;
  runStartNotified: boolean;

  phase: GamePhase;
  introBeat: number;
  time: number;
  durationSeconds: number;

  generator: WorldGenerator;
  rows: Tile[][];
  player: PlayerState;

  cameraX: number;
  cameraY: number;
  cameraCreepOffset: number;
  stallTimer: number;
  surfaceLoiterTimer: number;
  stallRefY: number;
  collapseY: number;
  spotlightX: number;
  suspicion: number;
  sharpEdgeTimer: number;
  flareBlindTimer: number;
  storedFlares: number;
  flareCooldown: number;
  emptyFlareHintCooldown: number;
  goldRushCharge: number;
  goldRushTimer: number;
  moonshineTimer: number;
  moonshineGrace: boolean;
  extraLives: number;
  turboDigTimer: number;
  graceInvulnTimer: number;
  nauseaTimer: number;
  currentEnlightenedSeconds: number;
  longestEnlightenedSeconds: number;
  currentGoldRushSeconds: number;
  longestGoldRushSeconds: number;
  soberSeconds: number;
  enlightenedActive: boolean;
  enlightenedChain: number;
  hangoverTimer: number;
  pukeTimer: number;
  flinchTimer: number;
  tarBlindTimer: number;
  tarSplashCooldown: number;
  acidSplashCooldown: number;
  shockTimer: number;

  score: number;
  combo: number;
  maxCombo: number;
  comboTimer: number;
  maxDepthRow: number;
  initialBestDepth: number;
  passedBestDepth: boolean;
  mobAlerted: boolean;
  mobBark: MobBark | null;
  mobBarkCooldown: number;
  obstaclesCleared: number;
  coffinsSmashed: number;
  checkpointsReached: number;
  lastCheckpointDepth: number;
  sealedCheckpointRooms: Set<number>;

  digCooldown: number;
  coyoteTimer: number;
  jumpQueued: boolean;
  powerQueued: boolean;
  shakeAmount: number;

  particles: Particle[];
  floatingTexts: FloatingText[];
  fallingRubble: FallingRubble[];
  fallingPickups: FallingPickup[];
  critters: Critter[];
  digworms: Digworm[];
  creatureGibs: CreatureGib[];
  lizardProjectiles: LizardProjectile[];
  activeFlares: FlareProjectile[];
  flareBursts: FlareBurst[];
  discardedTools: DiscardedTool[];
  ricochetBullets: RicochetBullet[];
  boreBlasts: BoreBlastEffect[];
  tntBlasts: TntBlastEffect[];
  shockArcs: ShockArcEffect[];
  gasClouds: GasCloudEffect[];
  pendingChainBlasts: PendingChainBlast[];
  knockbackVx: number;
  mobShotCooldown: number;
  goldDeflectCooldown: number;
  nearEscapeHatch: boolean;
  lastRun: RunStats | null;
  pendingRun: RunStats | null;
  deathSequence: DeathSequence | null;
  lifeLostFreezeTimer: number;
  lifeBreakFx: LifeBreakFx | null;
  controlMode: ControlMode;

  controls: ControlState;
  pointer: EnginePointerState;
  touchStick: EngineTouchStickState;
  viewHeight: number;
}

export interface EngineOps {
  emitHud: () => void;
  finishRun: (cause: CauseOfEnd, impactX?: number, impactY?: number) => void;
  completeDeathToGameOver: () => void;
  tryConsumeMoonshineGrace: (cause: CauseOfEnd, impactX?: number, impactY?: number) => boolean;
  notifyRunStart: () => void;
  resolveVerticalCollisions: () => void;
  checkTileOverlaps: () => void;
  updateKeyboardAimAngle: () => void;
  computeAimTarget: () => AimTarget | null;
  breakTile: (row: number, col: number, tile: Tile) => void;
  collectPickup: (
    type: PickupTileType,
    worldX: number,
    worldY: number,
    row: number,
    col: number,
    isGolden: boolean,
    checkpointRoom?: number
  ) => void;
  handleEnlightenedFusionOrChain: (
    worldX: number,
    worldY: number,
    source: 'moonshine' | 'mushroom',
    alreadyCombined: boolean
  ) => void;
  addGoldRushCharge: (amount: number) => void;
  activateGoldRush: () => void;
  boostRowsForGoldRush: () => void;
  clearGoldRushBonusTiles: () => void;
  releaseUnsupportedPickupsInRegion: (
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number,
    withBlastPop: boolean
  ) => void;
  collapseFloatingCoffinsInRegion: (
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number
  ) => void;
  triggerUnsupportedGravelInRegion: (
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number,
    fuseSeconds?: number
  ) => void;
  triggerTarBlindness: (x: number, y: number, immediate: boolean) => void;
  triggerAcidHangover: (x: number, y: number, immediate: boolean) => void;
  armShockRelic: (tile: Tile, r: number, c: number) => void;
  detonateBoreBomb: (
    centerRow: number,
    centerCol: number,
    golden: boolean,
    chainDepth?: number,
    dirRow?: number,
    dirCol?: number
  ) => void;
  detonateDynamite: (centerRow: number, centerCol: number, chainDepth?: number) => void;
  triggerMobBark: (
    category: keyof typeof MOB_BARKS,
    tone: MobBarkTone,
    duration?: number,
    force?: boolean
  ) => void;
  launchFlare: (originX: number, originY: number, announcement?: string) => void;
  detonateFlareAtLight: (x: number, y: number) => void;
  populateCrittersForRows: (startRow: number, endRow: number) => void;
  maybeUnearthCritter: (row: number, col: number) => void;
  crushCritter: (cr: Critter, verb: string, basePoints?: number) => void;
  detonateBileSac: (
    cr: Critter,
    verb: string,
    basePoints?: number,
    selfDetonated?: boolean,
    chainDepth?: number
  ) => void;
}

export function isPickupTileType(type: Tile['type']): type is PickupTileType {
  return (
    type === 'loot' ||
    type === 'sharp_edge' ||
    type === 'lantern_flare' ||
    type === 'bore_bomb' ||
    type === 'moonshine' ||
    type === 'mushroom' ||
    type === 'extra_life' ||
    type === 'turbo_drill' ||
    type === 'astral_flask' ||
    type === 'flare_pack'
  );
}

export function quantize4WayDirection(dx: number, dy: number): { dirRow: number; dirCol: number } {
  if (Math.hypot(dx, dy) < 1) {
    return { dirRow: 1, dirCol: 0 };
  }
  if (Math.abs(dx) > Math.abs(dy)) {
    return { dirRow: 0, dirCol: dx > 0 ? 1 : -1 };
  }
  return { dirRow: dy >= 0 ? 1 : -1, dirCol: 0 };
}

export function arrowForDirection(dirRow: number, dirCol: number): string {
  if (dirRow > 0) return '▼';
  if (dirRow < 0) return '▲';
  if (dirCol > 0) return '▶';
  return '◀';
}

export function createInitialPlayer(): PlayerState {
  return {
    x: Math.floor(GRID_COLS / 2) * TILE_SIZE + (TILE_SIZE - PLAYER_WIDTH) / 2,
    y: SURFACE_GROUND_ROW * TILE_SIZE - PLAYER_HEIGHT,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    digSwingTimer: 0,
    powerStrikeTimer: 0,
    walkPhase: 0,
    aimAngle: Math.PI / 2,
  };
}

export function createInitialEngineState(): EngineState {
  return {
    currentRunId: '',
    currentRunToken: undefined,
    runStartNotified: false,
    phase: 'title',
    introBeat: 0,
    time: 0,
    durationSeconds: 0,
    generator: new WorldGenerator(),
    rows: [],
    player: createInitialPlayer(),
    cameraX: 0,
    cameraY: 0,
    cameraCreepOffset: 0,
    stallTimer: 0,
    surfaceLoiterTimer: 0,
    stallRefY: SURFACE_GROUND_ROW * TILE_SIZE,
    collapseY: -140,
    spotlightX: PLAYFIELD_WIDTH / 2,
    suspicion: 0,
    sharpEdgeTimer: 0,
    flareBlindTimer: 0,
    storedFlares: 0,
    flareCooldown: 0,
    emptyFlareHintCooldown: 0,
    goldRushCharge: 0,
    goldRushTimer: 0,
    moonshineTimer: 0,
    moonshineGrace: false,
    extraLives: STARTING_EXTRA_LIVES,
    turboDigTimer: 0,
    graceInvulnTimer: 0,
    nauseaTimer: 0,
    currentEnlightenedSeconds: 0,
    longestEnlightenedSeconds: 0,
    currentGoldRushSeconds: 0,
    longestGoldRushSeconds: 0,
    soberSeconds: 0,
    enlightenedActive: false,
    enlightenedChain: 0,
    hangoverTimer: 0,
    pukeTimer: 0,
    flinchTimer: 0,
    tarBlindTimer: 0,
    tarSplashCooldown: 0,
    acidSplashCooldown: 0,
    shockTimer: 0,
    score: 0,
    combo: 1,
    maxCombo: 1,
    comboTimer: 0,
    maxDepthRow: SURFACE_GROUND_ROW - 1,
    initialBestDepth: loadGuestProfile().bestDepth,
    passedBestDepth: false,
    mobAlerted: false,
    mobBark: null,
    mobBarkCooldown: 0,
    obstaclesCleared: 0,
    coffinsSmashed: 0,
    checkpointsReached: 0,
    lastCheckpointDepth: 0,
    sealedCheckpointRooms: new Set(),
    digCooldown: 0,
    coyoteTimer: 0,
    jumpQueued: false,
    powerQueued: false,
    shakeAmount: 0,
    particles: [],
    floatingTexts: [],
    fallingRubble: [],
    fallingPickups: [],
    critters: [],
    digworms: [],
    creatureGibs: [],
    lizardProjectiles: [],
    activeFlares: [],
    flareBursts: [],
    discardedTools: [],
    ricochetBullets: [],
    boreBlasts: [],
    tntBlasts: [],
    shockArcs: [],
    gasClouds: [],
    pendingChainBlasts: [],
    knockbackVx: 0,
    mobShotCooldown: 0,
    goldDeflectCooldown: 0,
    nearEscapeHatch: false,
    lastRun: null,
    pendingRun: null,
    deathSequence: null,
    lifeLostFreezeTimer: 0,
    lifeBreakFx: null,
    controlMode: loadControlMode(),
    controls: {
      left: false,
      right: false,
      down: false,
      up: false,
      powerDig: false,
      escape: false,
    },
    pointer: {
      active: false,
      canvasX: 0,
      canvasY: 0,
      down: false,
      powerQueued: false,
      moveImpulseTimer: 0,
    },
    touchStick: {
      active: false,
      pointerId: -1,
      anchorX: 0,
      anchorY: 0,
      currentX: 0,
      currentY: 0,
      jumpTriggered: false,
    },
    viewHeight: CANVAS_HEIGHT,
  };
}

export function isEnlightenedActive(s: EngineState): boolean {
  return (
    (s.hangoverTimer <= 0 && s.moonshineTimer > 0 && s.nauseaTimer > 0) ||
    (s.enlightenedActive && s.goldRushTimer > 0)
  );
}

export function isFullImmortal(s: EngineState): boolean {
  return s.goldRushTimer > 0 || s.enlightenedActive;
}

export function isInvulnerable(s: EngineState): boolean {
  return isFullImmortal(s) || s.graceInvulnTimer > 0;
}

export function getDepthMeters(s: EngineState): number {
  return Math.max(0, (s.maxDepthRow - (SURFACE_GROUND_ROW - 1)) * METERS_PER_ROW);
}

export function isBoxOverlappingSubCells(
  rows: Tile[][],
  left: number,
  top: number,
  right: number,
  bottom: number,
  includeBuriedCollectibles = false
): boolean {
  const srFrom = Math.max(0, Math.floor(top / SUB_SIZE));
  const srTo = Math.min(rows.length * SUB_RES - 1, Math.floor(bottom / SUB_SIZE));
  const scFrom = Math.max(0, Math.floor(left / SUB_SIZE));
  const scTo = Math.min(GRID_COLS * SUB_RES - 1, Math.floor(right / SUB_SIZE));
  for (let sr = srFrom; sr <= srTo; sr++) {
    for (let sc = scFrom; sc <= scTo; sc++) {
      if (isSubCellSolid(rows, sr, sc, includeBuriedCollectibles)) return true;
    }
  }
  return false;
}

export function isTileNearPlayerView(s: EngineState, row: number, col: number): boolean {
  const worldX = col * TILE_SIZE + TILE_SIZE / 2;
  const worldY = row * TILE_SIZE + TILE_SIZE / 2;
  const margin = TILE_SIZE * 1.5;
  return (
    worldX >= s.cameraX + DEPTH_BAR_WIDTH - margin &&
    worldX <= s.cameraX + CANVAS_WIDTH + margin &&
    worldY >= s.cameraY - margin &&
    worldY <= s.cameraY + s.viewHeight + margin
  );
}

export function spawnParticles(
  s: EngineState,
  x: number,
  y: number,
  color: string,
  count: number
): void {
  for (let i = 0; i < count; i++) {
    if (s.particles.length >= MAX_PARTICLES) break;
    const angle = Math.random() * Math.PI * 2;
    const speed = 50 + Math.random() * 190;
    const life = 0.28 + Math.random() * 0.42;
    s.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      life,
      maxLife: life,
      color,
      size: 2.5 + Math.random() * 4,
    });
  }
}

export function addFloatingText(
  s: EngineState,
  x: number,
  y: number,
  text: string,
  color: string
): void {
  if (s.floatingTexts.length >= MAX_FLOATING_TEXTS) {
    s.floatingTexts.shift();
  }
  s.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.15,
    maxLife: 1.15,
  });
}

export function materialForTile(type: Tile['type']): DigMaterial {
  if (type === 'root') return 'root';
  if (type === 'coffin' || type === 'vault_chest') return 'wood';
  if (
    type === 'rock' ||
    type === 'ruin_stone' ||
    type === 'hellstone' ||
    type === 'vault_brick' ||
    type === 'station_alloy'
  ) {
    return 'stone';
  }
  return 'dirt';
}

export function colorForTile(type: Tile['type']): string {
  switch (type) {
    case 'clay':
      return '#854930';
    case 'rock':
      return '#64748b';
    case 'ruin_stone':
      return '#ca8a04';
    case 'moss_earth':
      return '#14b8a6';
    case 'bounce_cap':
      return '#3b82f6';
    case 'hellstone':
      return '#dc2626';
    case 'flesh_mass':
      return '#9f1239';
    case 'station_alloy':
      return '#64748b';
    case 'tar_oil':
      return '#1c1917';
    case 'bile_acid':
      return '#84cc16';
    case 'shock_relic':
      return '#d97706';
    case 'root':
      return '#a16207';
    case 'coffin':
      return '#b45309';
    case 'gravel':
      return '#a8a29e';
    case 'boulder':
      return '#1e293b';
    case 'pipe':
    case 'steam_pipe':
      return '#94a3b8';
    case 'crypt_brick':
      return '#334155';
    case 'vault_brick':
      return '#b45309';
    case 'vault_chest':
      return '#fbbf24';
    default:
      return '#6b4c35';
  }
}

export function buildHudSnapshot(s: EngineState): HudSnapshot {
  const depthMeters = getDepthMeters(s);
  const stratum = s.generator.getStratumForDepth(depthMeters);
  const heatDist = s.mobAlerted
    ? Math.max(0, Math.round((s.player.y - s.collapseY) / TILE_SIZE))
    : Math.max(0, MOB_ALERT_DEPTH_METERS - depthMeters);

  return {
    phase: s.phase,
    depthMeters,
    score: Math.round(s.score),
    combo: s.combo,
    maxCombo: s.maxCombo,
    durationSeconds: s.durationSeconds,
    suspicion: Math.round(s.suspicion),
    heatDistanceMeters: heatDist,
    stratum,
    stratumLabel: STRATA_CONFIG[stratum].label,
    sharpEdgeTimer: s.sharpEdgeTimer,
    flareBlindTimer: s.flareBlindTimer,
    storedFlares: s.storedFlares,
    goldRushCharge: Math.round(s.goldRushCharge),
    goldRushTimer: s.goldRushTimer,
    moonshineTimer: s.moonshineTimer,
    moonshineGrace: s.moonshineGrace,
    extraLives: s.extraLives,
    lifeLostFreezeTimer: s.lifeLostFreezeTimer,
    turboDigTimer: s.turboDigTimer,
    nauseaTimer: s.nauseaTimer,
    enlightenedStreakSeconds: s.currentEnlightenedSeconds,
    longestEnlightenedSeconds: s.longestEnlightenedSeconds,
    enlightenedActive: s.enlightenedActive,
    enlightenedChain: s.enlightenedChain,
    hangoverTimer: s.hangoverTimer,
    pukeTimer: s.pukeTimer,
    flinchTimer: s.flinchTimer,
    tarBlindTimer: s.tarBlindTimer,
    shockTimer: s.shockTimer,
    nearEscapeHatch: s.nearEscapeHatch,
    checkpointsReached: s.checkpointsReached,
    obstaclesCleared: s.obstaclesCleared,
    coffinsSmashed: s.coffinsSmashed,
    lastRun: s.lastRun,
    introBeat: s.introBeat,
    muted: soundFx.isMuted(),
    mobAlerted: s.mobAlerted,
    controlMode: s.controlMode,
  };
}
