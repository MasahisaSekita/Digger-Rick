import { soundFx, type DigMaterial } from './audio';
import { getDecorParticleColor, isDestructibleEmptyDecor } from './tileDecor';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CHECKPOINT_INTERVAL_ROWS,
  DEPTH_BAR_WIDTH,
  DIG_COOLDOWN,
  ENLIGHTENED_DURATION,
  FLARE_BLIND_DURATION,
  GOLD_RUSH_CLUTCH_EXTEND,
  GOLD_RUSH_CLUTCH_WINDOW,
  GOLD_RUSH_COFFIN_CHARGE,
  GOLD_RUSH_DURATION,
  GOLD_RUSH_GOLD_TEETH_CHARGE,
  GOLD_RUSH_LOOT_CHARGE,
  GRAVITY,
  GRID_COLS,
  HANGOVER_DURATION,
  JUMP_VELOCITY,
  MAX_ENLIGHTENED_CHAIN,
  MAX_FALL_SPEED,
  MAX_MOBILE_CANVAS_HEIGHT,
  MAX_STORED_FLARES,
  METERS_PER_ROW,
  MOB_ALERT_DEPTH_METERS,
  MOB_BARKS,
  MOONSHINE_DURATION,
  MOVE_SPEED,
  NAUSEA_DURATION,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  POWER_BRUSH_RADIUS,
  POWER_SWEEP_RADIUS,
  SHARP_EDGE_DURATION,
  SHOCK_RADIUS_PX,
  SHOCK_STUN_DURATION,
  SHOCK_WINDUP_DURATION,
  SHOVEL_REACH,
  STALL_CREEP_BASE_SPEED,
  STALL_CREEP_MAX_SPEED,
  STALL_GRACE_SECONDS,
  STRATA_CONFIG,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  SURFACE_LOITER_GRACE_SECONDS,
  SURFACE_LOITER_LIMIT_SECONDS,
  TAR_BLIND_DURATION,
  TAR_FIRE_DURATION,
  TILE_SIZE,
  getEnlightenedChainTier,
  pickCauseQuip,
} from './constants';
import {
  WorldGenerator,
  carveSubMaskCircle,
  carveSubMaskSweep,
  castSpotlightRayY,
  findTopDugOpeningSpan,
  getSteamJetReachPx,
  getSteamPipeActiveDirections,
  isBrushCarvableTile,
  isBuriedInStratum,
  isDestructibleTile,
  isEarthTileType,
  isPointInShovelSweep,
  isSolidTile,
  isSubCellSolid,
  revertGoldRushBonusTiles,
} from './generator';
import { renderGame } from './renderer';
import {
  loadControlMode,
  loadGuestProfile,
  saveControlMode,
  saveGuestRun,
  toLocalDateTag,
} from './storage';
import type {
  AimTarget,
  BoreBlastEffect,
  CauseOfEnd,
  ControlMode,
  Critter,
  CritterKind,
  DeathSequence,
  DiscardedTool,
  EarthTileType,
  FallingPickup,
  FallingRubble,
  FlareBurst,
  FlareProjectile,
  FloatingText,
  GamePhase,
  HudSnapshot,
  MobBark,
  MobBarkTone,
  Particle,
  PickupTileType,
  PlayerState,
  RicochetBullet,
  RunStats,
  ShockArcEffect,
  StratumId,
  Tile,
  TntBlastEffect,
} from './types';

export interface ControlState {
  left: boolean;
  right: boolean;
  down: boolean;
  up: boolean;
  powerDig: boolean;
  escape: boolean;
}

const MAX_CHAIN_DEPTH = 4;
const MAX_PENDING_CHAIN_BLASTS = 6;
const MAX_PARTICLES = 220;
const MAX_FLOATING_TEXTS = 18;
const MAX_BLAST_EFFECTS = 14;
const MAX_RICOCHET_BULLETS = 14;

function isPickupTileType(type: Tile['type']): type is PickupTileType {
  return (
    type === 'loot' ||
    type === 'sharp_edge' ||
    type === 'lantern_flare' ||
    type === 'bore_bomb' ||
    type === 'moonshine' ||
    type === 'mushroom'
  );
}

interface PendingChainBlast {
  row: number;
  col: number;
  kind: 'bore_bomb';
  timer: number;
  golden: boolean;
  chainDepth: number;
  dirRow: number;
  dirCol: number;
}

function quantize4WayDirection(dx: number, dy: number): { dirRow: number; dirCol: number } {
  if (Math.hypot(dx, dy) < 1) {
    return { dirRow: 1, dirCol: 0 };
  }
  if (Math.abs(dx) > Math.abs(dy)) {
    return { dirRow: 0, dirCol: dx > 0 ? 1 : -1 };
  }
  return { dirRow: dy >= 0 ? 1 : -1, dirCol: 0 };
}

function arrowForDirection(dirRow: number, dirCol: number): string {
  if (dirRow > 0) return '▼';
  if (dirRow < 0) return '▲';
  if (dirCol > 0) return '▶';
  return '◀';
}

export class DiggerGameEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private lastTimestamp = 0;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onRunComplete: (run: RunStats) => void;
  private onRunStart?: (runId: string) => void;
  private currentRunId = '';
  private currentRunToken: string | undefined;
  private runStartNotified = false;

  private phase: GamePhase = 'title';
  private introBeat = 0;
  private time = 0;
  private durationSeconds = 0;

  private generator = new WorldGenerator();
  private rows: Tile[][] = [];
  private player: PlayerState = this.createInitialPlayer();

  private cameraX = 0;
  private cameraY = 0;
  private cameraCreepOffset = 0;
  private stallTimer = 0;
  private surfaceLoiterTimer = 0;
  private stallRefY = SURFACE_GROUND_ROW * TILE_SIZE;
  private collapseY = -140;
  private spotlightX = PLAYFIELD_WIDTH / 2;
  private suspicion = 0;
  private sharpEdgeTimer = 0;
  private flareBlindTimer = 0;
  private storedFlares = 0;
  private flareCooldown = 0;
  private emptyFlareHintCooldown = 0;
  private goldRushCharge = 0;
  private goldRushTimer = 0;
  private moonshineTimer = 0;
  private moonshineGrace = false;
  private graceInvulnTimer = 0;
  private nauseaTimer = 0;
  private currentEnlightenedSeconds = 0;
  private longestEnlightenedSeconds = 0;
  private currentGoldRushSeconds = 0;
  private longestGoldRushSeconds = 0;
  private soberSeconds = 0;
  private enlightenedActive = false;
  private enlightenedChain = 0;
  private hangoverTimer = 0;
  private pukeTimer = 0;
  private flinchTimer = 0;
  private tarBlindTimer = 0;
  private tarSplashCooldown = 0;
  private shockTimer = 0;

  private score = 0;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private maxDepthRow = SURFACE_GROUND_ROW - 1;
  private initialBestDepth = 0;
  private passedBestDepth = false;
  private mobAlerted = false;
  private mobBark: MobBark | null = null;
  private mobBarkCooldown = 0;
  private obstaclesCleared = 0;
  private coffinsSmashed = 0;
  private checkpointsReached = 0;
  private lastCheckpointDepth = 0;

  private digCooldown = 0;
  private coyoteTimer = 0;
  private jumpQueued = false;
  private powerQueued = false;
  private shakeAmount = 0;

  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private fallingRubble: FallingRubble[] = [];
  private fallingPickups: FallingPickup[] = [];
  private critters: Critter[] = [];
  private activeFlares: FlareProjectile[] = [];
  private flareBursts: FlareBurst[] = [];
  private discardedTools: DiscardedTool[] = [];
  private ricochetBullets: RicochetBullet[] = [];
  private boreBlasts: BoreBlastEffect[] = [];
  private tntBlasts: TntBlastEffect[] = [];
  private shockArcs: ShockArcEffect[] = [];
  private pendingChainBlasts: PendingChainBlast[] = [];
  private knockbackVx = 0;
  private mobShotCooldown = 0;
  private goldDeflectCooldown = 0;
  private nearEscapeHatch = false;
  private lastRun: RunStats | null = null;
  private pendingRun: RunStats | null = null;
  private deathSequence: DeathSequence | null = null;
  private controlMode: ControlMode = loadControlMode();

  private controls: ControlState = {
    left: false,
    right: false,
    down: false,
    up: false,
    powerDig: false,
    escape: false,
  };

  private pointer = {
    active: false,
    canvasX: 0,
    canvasY: 0,
    down: false,
    powerQueued: false,
    moveImpulseTimer: 0,
  };

  private touchStick = {
    active: false,
    pointerId: -1,
    anchorX: 0,
    anchorY: 0,
    currentX: 0,
    currentY: 0,
    jumpTriggered: false,
  };

  private needsPausedRender = true;
  private hudSyncAccumulator = 0;
  private viewHeight = CANVAS_HEIGHT;

  constructor(
    onHudUpdate: (hud: HudSnapshot) => void,
    onRunComplete: (run: RunStats) => void,
    onRunStart?: (runId: string) => void
  ) {
    this.onHudUpdate = onHudUpdate;
    this.onRunComplete = onRunComplete;
    this.onRunStart = onRunStart;
    this.resetWorld('title');
  }

  attachRunToken(runId: string, runToken: string): void {
    if (!runId || !runToken) return;
    if (this.currentRunId === runId) {
      this.currentRunToken = runToken;
    }
    if (this.pendingRun && this.pendingRun.id === runId) {
      this.pendingRun.runToken = runToken;
    }
    if (this.lastRun && this.lastRun.id === runId) {
      this.lastRun.runToken = runToken;
    }
  }

  private notifyRunStart(): void {
    if (this.runStartNotified || !this.currentRunId) return;
    this.runStartNotified = true;
    this.onRunStart?.(this.currentRunId);
  }

  private createInitialPlayer(): PlayerState {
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

  private isEnlightenedActive(): boolean {
    return (
      (this.hangoverTimer <= 0 && this.moonshineTimer > 0 && this.nauseaTimer > 0) ||
      (this.enlightenedActive && this.goldRushTimer > 0)
    );
  }

  private isFullImmortal(): boolean {
    return this.goldRushTimer > 0 || this.enlightenedActive;
  }

  private isInvulnerable(): boolean {
    return this.isFullImmortal() || this.graceInvulnTimer > 0;
  }

  private getDepthMeters(): number {
    return Math.max(0, (this.maxDepthRow - (SURFACE_GROUND_ROW - 1)) * METERS_PER_ROW);
  }

  attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    if (canvas.height !== this.viewHeight) {
      canvas.height = this.viewHeight;
    }
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.needsPausedRender = true;
    this.startLoop();
    this.emitHud();
  }

  setViewportHeight(height: number): void {
    const clamped = Math.round(
      Math.max(CANVAS_HEIGHT, Math.min(MAX_MOBILE_CANVAS_HEIGHT, height || CANVAS_HEIGHT))
    );
    if (clamped === this.viewHeight) return;
    this.viewHeight = clamped;
    if (this.canvas && this.canvas.height !== clamped) {
      this.canvas.height = clamped;
    }
    this.needsPausedRender = true;
    if (this.ctx) {
      this.render();
    }
  }

  detach(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    soundFx.updateMusic(null);
    soundFx.updateStreakChoir(0);
    this.canvas = null;
    this.ctx = null;
  }

  startIntro(): void {
    this.resetWorld('intro');
    this.introBeat = 0;
    this.emitHud();
  }

  advanceIntroOrStart(): void {
    if (this.phase === 'title') {
      this.startIntro();
      return;
    }
    if (this.phase === 'intro') {
      if (this.introBeat < 3) {
        this.introBeat += 1;
        this.emitHud();
      } else {
        this.beginPlay();
      }
    }
  }

  prevIntroBeat(): void {
    if (this.phase === 'intro' && this.introBeat > 0) {
      this.introBeat -= 1;
      this.emitHud();
    }
  }

  setIntroBeat(index: number): void {
    if (this.phase === 'intro') {
      this.introBeat = Math.max(0, Math.min(3, Math.floor(index)));
      this.emitHud();
    }
  }

  skipIntroToPlay(): void {
    this.resetWorld('playing');
    this.emitHud();
  }

  private beginPlay(): void {
    this.phase = 'playing';
    this.notifyRunStart();
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.needsPausedRender = true;
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  toggleMute(): void {
    soundFx.toggleMute();
    this.emitHud();
  }

  syncAudioHud(): void {
    this.emitHud();
  }

  setBestDepthBaseline(bestDepth: number): void {
    if (!Number.isFinite(bestDepth) || bestDepth <= this.initialBestDepth) return;
    this.initialBestDepth = bestDepth;
    if (this.getDepthMeters() > bestDepth) {
      this.passedBestDepth = true;
    }
  }

  setControlMode(mode: ControlMode): void {
    if (this.controlMode === mode) return;
    this.controlMode = mode;
    saveControlMode(mode);
    if (mode === 'keyboard') {
      this.clearPointer();
    }
    this.emitHud();
  }

  toggleControlMode(): void {
    this.setControlMode(this.controlMode === 'keyboard' ? 'mouse_keyboard' : 'keyboard');
  }

  triggerEscape(): void {
    if (this.phase === 'playing' && this.nearEscapeHatch) {
      this.finishRun('escaped');
    }
  }

  triggerFlare(): boolean {
    if (this.phase !== 'playing') return false;
    const originX = this.player.x + PLAYER_WIDTH / 2;
    const originY = this.player.y + 8;
    if (this.storedFlares <= 0) {
      if (this.emptyFlareHintCooldown <= 0) {
        this.emptyFlareHintCooldown = 0.9;
        this.addFloatingText(originX, originY - 12, 'NO FLARES!', '#94a3b8');
      }
      return false;
    }
    if (this.flareCooldown > 0) return false;
    this.storedFlares--;
    this.flareCooldown = 0.75;
    this.launchFlare(originX, originY, 'FLARE AWAY!');
    this.emitHud();
    return true;
  }

  skipDeathToGameOver(): void {
    if (this.phase === 'dying') {
      this.completeDeathToGameOver();
    }
  }

  setControl(key: keyof ControlState, active: boolean): void {
    const prev = this.controls[key];
    this.controls[key] = active;

    if (active && !prev) {
      if (key === 'up') this.jumpQueued = true;
      if (key === 'powerDig') this.powerQueued = true;
      if (key === 'escape') this.triggerEscape();
    }
  }

  resetControls(): void {
    this.controls = {
      left: false,
      right: false,
      down: false,
      up: false,
      powerDig: false,
      escape: false,
    };
    this.pointer.down = false;
    this.pointer.powerQueued = false;
    this.pointer.moveImpulseTimer = 0;
    this.touchStick.active = false;
    this.touchStick.pointerId = -1;
    this.touchStick.jumpTriggered = false;
  }

  startTouchDrag(pointerId: number, canvasX: number, canvasY: number): void {
    this.touchStick.active = true;
    this.touchStick.pointerId = pointerId;
    this.touchStick.anchorX = canvasX;
    this.touchStick.anchorY = canvasY;
    this.touchStick.currentX = canvasX;
    this.touchStick.currentY = canvasY;
    this.touchStick.jumpTriggered = false;
  }

  moveTouchDrag(pointerId: number, canvasX: number, canvasY: number): void {
    if (!this.touchStick.active || this.touchStick.pointerId !== pointerId) return;
    this.touchStick.currentX = canvasX;
    this.touchStick.currentY = canvasY;
  }

  endTouchDrag(pointerId: number): void {
    if (!this.touchStick.active || this.touchStick.pointerId !== pointerId) return;
    this.touchStick.active = false;
    this.touchStick.pointerId = -1;
    this.touchStick.jumpTriggered = false;
  }

  setPointerState(
    canvasX: number,
    canvasY: number,
    down: boolean,
    triggerPower = false
  ): void {
    if (this.controlMode === 'keyboard') return;
    this.pointer.active = true;
    this.pointer.canvasX = canvasX;
    this.pointer.canvasY = canvasY;
    this.pointer.down = down;
    this.pointer.moveImpulseTimer = 0.14;
    if (triggerPower) {
      this.pointer.powerQueued = true;
    }
  }

  updatePointerPosition(canvasX: number, canvasY: number): void {
    if (this.controlMode === 'keyboard') return;
    this.pointer.active = true;
    this.pointer.canvasX = canvasX;
    this.pointer.canvasY = canvasY;
  }

  releasePointer(): void {
    this.pointer.down = false;
  }

  clearPointer(): void {
    this.pointer.active = false;
    this.pointer.down = false;
    this.pointer.powerQueued = false;
  }

  private resetWorld(targetPhase: GamePhase): void {
    this.phase = targetPhase;
    this.currentRunId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.currentRunToken = undefined;
    this.runStartNotified = false;
    this.generator = new WorldGenerator();
    this.rows = this.generator.generateRows(0, 60);
    this.player = this.createInitialPlayer();
    this.cameraX = this.computeTargetCameraX();
    this.cameraY = 0;
    this.cameraCreepOffset = 0;
    this.stallTimer = 0;
    this.surfaceLoiterTimer = 0;
    this.stallRefY = this.player.y;
    this.collapseY = (SURFACE_GROUND_ROW - 2) * TILE_SIZE;
    this.spotlightX = PLAYFIELD_WIDTH / 2;
    this.suspicion = 0;
    this.mobAlerted = false;
    this.mobBark = null;
    this.mobBarkCooldown = 0;
    this.sharpEdgeTimer = 0;
    this.flareBlindTimer = 0;
    this.storedFlares = 0;
    this.flareCooldown = 0;
    this.emptyFlareHintCooldown = 0;
    this.goldRushCharge = 0;
    this.goldRushTimer = 0;
    this.moonshineTimer = 0;
    this.moonshineGrace = false;
    this.graceInvulnTimer = 0;
    this.nauseaTimer = 0;
    this.currentEnlightenedSeconds = 0;
    this.longestEnlightenedSeconds = 0;
    this.currentGoldRushSeconds = 0;
    this.longestGoldRushSeconds = 0;
    this.soberSeconds = 0;
    this.enlightenedActive = false;
    this.enlightenedChain = 0;
    this.hangoverTimer = 0;
    this.pukeTimer = 0;
    this.flinchTimer = 0;
    this.tarBlindTimer = 0;
    this.tarSplashCooldown = 0;
    this.shockTimer = 0;
    this.durationSeconds = 0;
    this.score = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    soundFx.updateStreakChoir(0);
    this.maxDepthRow = SURFACE_GROUND_ROW - 1;
    this.initialBestDepth = loadGuestProfile().bestDepth;
    this.passedBestDepth = false;
    this.obstaclesCleared = 0;
    this.coffinsSmashed = 0;
    this.checkpointsReached = 0;
    this.lastCheckpointDepth = 0;
    this.digCooldown = 0;
    this.coyoteTimer = 0;
    this.jumpQueued = false;
    this.powerQueued = false;
    this.shakeAmount = 0;
    this.particles = [];
    this.floatingTexts = [];
    this.fallingRubble = [];
    this.fallingPickups = [];
    this.critters = [];
    this.populateCrittersForRows(SURFACE_GROUND_ROW + 2, this.rows.length - 1);
    this.activeFlares = [];
    this.flareBursts = [];
    this.discardedTools = [];
    this.ricochetBullets = [];
    this.boreBlasts = [];
    this.tntBlasts = [];
    this.shockArcs = [];
    this.pendingChainBlasts = [];
    this.knockbackVx = 0;
    this.mobShotCooldown = 0;
    this.goldDeflectCooldown = 0;
    this.nearEscapeHatch = false;
    this.pendingRun = null;
    this.deathSequence = null;
    this.needsPausedRender = true;
    this.resetControls();
    if (targetPhase === 'playing') {
      this.notifyRunStart();
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.lastTimestamp = performance.now();

    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      const isAnimatedPhase = this.phase === 'playing' || this.phase === 'dying';
      if (isAnimatedPhase || this.needsPausedRender) {
        this.render();
        if (!isAnimatedPhase) {
          this.needsPausedRender = false;
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    if (this.phase === 'dying') {
      this.time += dt;
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      this.updateDeathSequence(dt);
      this.updateEffects(dt);
      return;
    }

    if (this.phase !== 'playing') {
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      return;
    }

    this.time += dt;

    this.durationSeconds += dt;
    if (this.digCooldown > 0) this.digCooldown = Math.max(0, this.digCooldown - dt);
    if (this.player.digSwingTimer > 0) {
      this.player.digSwingTimer = Math.max(0, this.player.digSwingTimer - dt);
    }
    if (this.player.powerStrikeTimer > 0) {
      this.player.powerStrikeTimer = Math.max(0, this.player.powerStrikeTimer - dt);
    }
    if (this.sharpEdgeTimer > 0) {
      this.sharpEdgeTimer = Math.max(0, this.sharpEdgeTimer - dt);
      if (this.sharpEdgeTimer === 0) {
        const px = this.player.x + PLAYER_WIDTH / 2;
        const py = this.player.y + PLAYER_HEIGHT / 2;
        this.discardedTools.push({
          x: px,
          y: py,
          vx: -this.player.facing * 135,
          vy: -250,
          rot: this.player.aimAngle,
          vrot: -this.player.facing * 10,
          life: 0.95,
          maxLife: 0.95,
        });
        soundFx.playDig('clang');
        this.addFloatingText(px, py - 22, 'OUT OF FUEL!', '#fb923c');
      }
    }
    if (this.flareBlindTimer > 0) this.flareBlindTimer = Math.max(0, this.flareBlindTimer - dt);
    if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    if (this.emptyFlareHintCooldown > 0) {
      this.emptyFlareHintCooldown = Math.max(0, this.emptyFlareHintCooldown - dt);
    }
    if (this.goldRushTimer > 0) {
      this.goldRushTimer = Math.max(0, this.goldRushTimer - dt);
      if (this.goldRushTimer === 0) {
        this.goldRushCharge = 0;
        this.clearGoldRushBonusTiles();
      }
    }
    if (this.graceInvulnTimer > 0) {
      this.graceInvulnTimer = Math.max(0, this.graceInvulnTimer - dt);
    }
    if (this.pukeTimer > 0) {
      this.pukeTimer = Math.max(0, this.pukeTimer - dt);
    }
    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
    }
    if (this.tarBlindTimer > 0) {
      this.tarBlindTimer = Math.max(0, this.tarBlindTimer - dt);
    }
    if (this.tarSplashCooldown > 0) {
      this.tarSplashCooldown = Math.max(0, this.tarSplashCooldown - dt);
    }
    if (this.shockTimer > 0) {
      if (this.isEnlightenedActive() || this.goldRushTimer > 0) {
        this.shockTimer = 0;
      } else {
        this.shockTimer = Math.max(0, this.shockTimer - dt);
      }
    }
    const prevMoonshine = this.moonshineTimer;
    if (this.moonshineTimer > 0) {
      this.moonshineTimer = Math.max(0, this.moonshineTimer - dt);
      if (this.moonshineTimer === 0) {
        this.moonshineGrace = false;
      }
    }
    if (this.nauseaTimer > 0) {
      this.nauseaTimer = Math.max(0, this.nauseaTimer - dt);
    }
    if (this.hangoverTimer > 0) {
      this.hangoverTimer = Math.max(0, this.hangoverTimer - dt);
    }
    const wasEnlightened = this.enlightenedActive;
    const canBeEnlightenedNow =
      this.hangoverTimer <= 0 && this.moonshineTimer > 0 && this.nauseaTimer > 0;
    const stillEnlightened =
      canBeEnlightenedNow || (wasEnlightened && this.goldRushTimer > 0);
    this.enlightenedActive = stillEnlightened;

    if (!wasEnlightened && stillEnlightened) {
      // Hangover just expired while both Moonshine and Nausea II remained active -> fuse cleanly
      const px = this.player.x + PLAYER_WIDTH / 2;
      const py = this.player.y + PLAYER_HEIGHT / 2;
      const synced = Math.max(this.moonshineTimer, this.nauseaTimer, ENLIGHTENED_DURATION);
      this.moonshineTimer = synced;
      this.nauseaTimer = synced;
      this.suspicion = 0;
      this.moonshineGrace = false;
      this.handleEnlightenedFusionOrChain(px, py, 'mushroom', false);
    }

    if (wasEnlightened && !stillEnlightened) {
      this.hangoverTimer = HANGOVER_DURATION;
      this.moonshineGrace = false;
      this.graceInvulnTimer = Math.max(this.graceInvulnTimer, 1.0);
      soundFx.playEnlightenedEnd();
      const px = this.player.x + PLAYER_WIDTH / 2;
      const py = this.player.y + PLAYER_HEIGHT / 2;
      this.spawnParticles(px, py, '#c084fc', 10);
      this.spawnParticles(px, py, '#94a3b8', 8);
      this.addFloatingText(
        px,
        this.player.y - 22,
        `HANGOVER! (${HANGOVER_DURATION}s) • 1s GRACE`,
        '#cbd5e1'
      );
    } else if (
      prevMoonshine > 0 &&
      this.moonshineTimer === 0 &&
      this.goldRushTimer <= 0 &&
      !stillEnlightened
    ) {
      this.moonshineGrace = false;
      this.addFloatingText(
        this.player.x + PLAYER_WIDTH / 2,
        this.player.y - 18,
        'MOONSHINE WORE OFF!',
        '#94a3b8'
      );
    }

    if (stillEnlightened) {
      this.currentEnlightenedSeconds += dt;
      if (this.currentEnlightenedSeconds > this.longestEnlightenedSeconds) {
        this.longestEnlightenedSeconds = this.currentEnlightenedSeconds;
      }
    } else {
      this.currentEnlightenedSeconds = 0;
      this.enlightenedChain = 0;
    }

    if (this.goldRushTimer > 0) {
      this.currentGoldRushSeconds += dt;
      if (this.currentGoldRushSeconds > this.longestGoldRushSeconds) {
        this.longestGoldRushSeconds = this.currentGoldRushSeconds;
      }
    } else {
      this.currentGoldRushSeconds = 0;
    }

    if (
      !stillEnlightened &&
      this.moonshineTimer <= 0 &&
      this.nauseaTimer <= 0 &&
      this.hangoverTimer <= 0
    ) {
      this.soberSeconds += dt;
    }

    soundFx.updateMusic({
      moonshine: this.moonshineTimer > 0 || this.enlightenedActive,
      mushroom: this.nauseaTimer > 0 || this.enlightenedActive,
      goldRush: this.goldRushTimer > 0,
    });
    soundFx.updateStreakChoir(this.enlightenedActive ? this.enlightenedChain : 0);
    if (this.mobShotCooldown > 0) this.mobShotCooldown = Math.max(0, this.mobShotCooldown - dt);
    if (this.goldDeflectCooldown > 0) {
      this.goldDeflectCooldown = Math.max(0, this.goldDeflectCooldown - dt);
    }
    if (Math.abs(this.knockbackVx) > 1) {
      this.knockbackVx *= Math.max(0, 1 - dt * 8.5);
    } else {
      this.knockbackVx = 0;
    }
    if (this.pointer.moveImpulseTimer > 0) {
      this.pointer.moveImpulseTimer = Math.max(0, this.pointer.moveImpulseTimer - dt);
    }
    if (this.shakeAmount > 0) this.shakeAmount = Math.max(0, this.shakeAmount - dt * 28);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    this.ensureRowsAhead();
    // Dig first so carved openings are immediately walkable on the same frame
    this.handleDigging(dt);
    const wasGroundedBeforeMove = this.player.grounded;
    const preMoveVy = this.player.vy;
    this.updatePlayerMovement(dt);
    const landedHardOrDropped = !wasGroundedBeforeMove && this.player.grounded && preMoveVy > 40;
    this.updateWorldHazards(dt);
    this.updateCritters(dt, landedHardOrDropped);
    this.updatePressure(dt);
    this.updateEffects(dt);

    // Camera follows Rick smoothly both horizontally and downward (plus stall-creep push!)
    const targetCamX = this.computeTargetCameraX();
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 8.5);
    const baseTargetCamY = Math.max(0, this.player.y - this.viewHeight * 0.42);
    const targetCamY = baseTargetCamY + this.cameraCreepOffset;
    const camFollowY = this.player.vy > MAX_FALL_SPEED ? 16 : 8.5;
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * camFollowY);
    // Keep Rick visible with look-ahead room during high-speed uncapped Gold Rush plummets
    if (this.player.vy > MAX_FALL_SPEED) {
      const minFastFallCamY = Math.max(0, this.player.y - this.viewHeight * 0.56);
      if (this.cameraY < minFastFallCamY) {
        this.cameraY = minFastFallCamY;
      }
    }

    this.hudSyncAccumulator += dt;
    if (this.hudSyncAccumulator >= 0.08) {
      this.hudSyncAccumulator = 0;
      this.emitHud();
    }
  }

  private computeTargetCameraX(): number {
    const viewCenterX = DEPTH_BAR_WIDTH + (CANVAS_WIDTH - DEPTH_BAR_WIDTH) / 2;
    const minCamX = -DEPTH_BAR_WIDTH - 14;
    const maxCamX = PLAYFIELD_WIDTH - CANVAS_WIDTH + 14;
    const desired = this.player.x + PLAYER_WIDTH / 2 - viewCenterX;
    return Math.max(minCamX, Math.min(maxCamX, desired));
  }

  private ensureRowsAhead(): void {
    const horizonY = Math.max(this.cameraY + this.viewHeight, this.player.y + this.viewHeight);
    const neededRows = Math.ceil(horizonY / TILE_SIZE) + 28;
    if (this.rows.length < neededRows) {
      const startRow = this.rows.length;
      const nextChunk = this.generator.generateRows(
        startRow,
        neededRows + 18,
        this.goldRushTimer > 0
      );
      this.rows.push(...nextChunk);
      this.populateCrittersForRows(startRow, this.rows.length - 1);
    }
  }

  private updatePlayerMovement(dt: number): void {
    if (this.shockTimer > 0) {
      this.player.vx = 0;
      this.player.vy = 0;
      this.jumpQueued = false;
      this.knockbackVx = 0;
      return;
    }

    let moveDir = 0;
    if (this.controls.left) moveDir -= 1;
    if (this.controls.right) moveDir += 1;

    // Move smoothly toward the clicked/held direction or touch-drag virtual stick
    if (moveDir === 0 && this.touchStick.active) {
      const dx = this.touchStick.currentX - this.touchStick.anchorX;
      const dy = this.touchStick.currentY - this.touchStick.anchorY;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 12) {
        moveDir = Math.sign(dx) * Math.min(1, (Math.abs(dx) - 12) / 34);
      }
      if (dy < -26 && dist >= 26 && Math.abs(dy) > Math.abs(dx) * 0.72) {
        if (!this.touchStick.jumpTriggered) {
          this.jumpQueued = true;
          this.touchStick.jumpTriggered = true;
        }
      } else if (dy > -14) {
        this.touchStick.jumpTriggered = false;
      }
    } else if (
      this.controlMode === 'mouse_keyboard' &&
      moveDir === 0 &&
      this.pointer.active &&
      (this.pointer.down || this.pointer.moveImpulseTimer > 0)
    ) {
      const px = this.player.x + PLAYER_WIDTH / 2;
      const worldX = this.pointer.canvasX + this.cameraX;
      const dx = worldX - px;
      if (Math.abs(dx) > 6) {
        moveDir = Math.sign(dx) * Math.min(1, Math.abs(dx) / 14);
      }
    }

    if (moveDir !== 0) {
      this.player.facing = moveDir > 0 ? 1 : -1;
    }

    // Update default keyboard aim angle when neither touch-drag nor pointer steers it
    if (!this.touchStick.active && (this.controlMode === 'keyboard' || !this.pointer.active)) {
      this.updateKeyboardAimAngle();
    }

    this.player.vx = moveDir * MOVE_SPEED + this.knockbackVx;
    if (moveDir !== 0 && this.player.grounded) {
      this.player.walkPhase += dt;
    }

    // Coyote time & jump
    if (this.player.grounded) {
      this.coyoteTimer = 0.09;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    if (this.jumpQueued) {
      this.jumpQueued = false;
      if (this.coyoteTimer > 0) {
        this.player.vy = JUMP_VELOCITY;
        this.player.grounded = false;
        this.coyoteTimer = 0;
        soundFx.playJump();
      }
    }

    // Gravity (uncapped falling acceleration during Gold Rush for fast chain-detonation drops)
    if (this.goldRushTimer > 0) {
      this.player.vy += GRAVITY * dt;
    } else {
      this.player.vy = Math.min(MAX_FALL_SPEED, this.player.vy + GRAVITY * dt);
    }

    // Horizontal step + collision
    this.player.x += this.player.vx * dt;
    this.player.x = Math.max(0, Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, this.player.x));
    this.resolveHorizontalCollisions();

    // Vertical step + collision (sub-stepped so high-speed Gold Rush drops never tunnel through 13px sub-cells)
    const wasGrounded = this.player.grounded;
    const impactSpeed = this.player.vy;
    const totalDy = this.player.vy * dt;
    const maxStep = SUB_SIZE * 0.75;
    const steps = Math.max(1, Math.ceil(Math.abs(totalDy) / maxStep));
    const stepDy = totalDy / steps;

    for (let s = 0; s < steps; s++) {
      this.player.y += stepDy;
      if (this.player.y < 0) {
        this.player.y = 0;
        this.player.vy = 0;
        break;
      }
      this.resolveVerticalCollisions();
      if (steps > 1) {
        this.checkTileOverlaps();
      }
      if (this.player.grounded || this.player.vy === 0 || (stepDy > 0 && this.player.vy < 0)) {
        break;
      }
    }

    // Landing thump after falls (subtle on normal landings, heavy shockwave on Gold Rush drops)
    if (!wasGrounded && this.player.grounded && impactSpeed > 180) {
      if (impactSpeed > MAX_FALL_SPEED + 120) {
        const thump = Math.min(6.5, 2 + (impactSpeed - MAX_FALL_SPEED) / 140);
        this.shakeAmount = Math.max(this.shakeAmount, thump);
        soundFx.playLand(true);
        soundFx.playDig('stone');
        this.spawnParticles(
          this.player.x + PLAYER_WIDTH / 2,
          this.player.y + PLAYER_HEIGHT,
          '#fde047',
          10
        );
      } else if (impactSpeed > 260) {
        soundFx.playLand(false);
      }
    }

    // Depth tracking & checkpoint milestone check
    const currentRow = Math.max(0, Math.floor((this.player.y + PLAYER_HEIGHT / 2) / TILE_SIZE));
    if (currentRow > this.maxDepthRow) {
      const gained = currentRow - this.maxDepthRow;
      this.maxDepthRow = currentRow;
      this.score += gained * 5;
      this.surfaceLoiterTimer = Math.max(0, this.surfaceLoiterTimer - gained * 2.5);

      const depthRow = Math.max(0, currentRow - (SURFACE_GROUND_ROW - 1));
      if (this.initialBestDepth >= 20 && !this.passedBestDepth && depthRow > this.initialBestDepth) {
        this.passedBestDepth = true;
        this.score += 300;
        soundFx.playCheckpoint();
        this.spawnParticles(
          this.player.x + PLAYER_WIDTH / 2,
          this.player.y - 6,
          '#fde047',
          22
        );
        this.addFloatingText(
          this.player.x + PLAYER_WIDTH / 2,
          this.player.y - 26,
          `NEW RECORD! ${depthRow}m +300`,
          '#fde047'
        );
      }

      const checkpointIndex = Math.floor(depthRow / CHECKPOINT_INTERVAL_ROWS);
      if (
        checkpointIndex > 0 &&
        checkpointIndex * CHECKPOINT_INTERVAL_ROWS > this.lastCheckpointDepth
      ) {
        this.lastCheckpointDepth = checkpointIndex * CHECKPOINT_INTERVAL_ROWS;
        this.checkpointsReached++;
        this.score += 250;
        soundFx.playCheckpoint();
        this.addFloatingText(
          this.player.x + PLAYER_WIDTH / 2,
          this.player.y - 18,
          `CHECKPOINT ${this.lastCheckpointDepth}m! +250`,
          '#34d399'
        );
      }
    }

    // Check pickups & escape hatch overlap
    this.checkTileOverlaps();
  }

  private resolveHorizontalCollisions(): void {
    const leftSubCol = Math.floor(this.player.x / SUB_SIZE);
    const rightSubCol = Math.floor((this.player.x + PLAYER_WIDTH - 0.01) / SUB_SIZE);
    const topSubRow = Math.floor((this.player.y + 3) / SUB_SIZE);
    const botSubRow = Math.floor((this.player.y + PLAYER_HEIGHT - 3) / SUB_SIZE);

    if (this.player.vx < 0) {
      let blockedCount = 0;
      for (let sr = topSubRow; sr <= botSubRow; sr++) {
        if (isSubCellSolid(this.rows, sr, leftSubCol)) {
          blockedCount++;
        }
      }

      if (blockedCount > 0) {
        // Step up 1-2 sub-cells (up to 26px) so Rick walks cleanly up diagonal carved slopes
        const lowestClearRow = botSubRow - blockedCount + 1;
        let onlyBottomBlocked = true;
        for (let sr = topSubRow; sr < lowestClearRow; sr++) {
          if (isSubCellSolid(this.rows, sr, leftSubCol)) {
            onlyBottomBlocked = false;
            break;
          }
        }
        const stepY = lowestClearRow * SUB_SIZE - PLAYER_HEIGHT;
        if (
          blockedCount <= 2 &&
          onlyBottomBlocked &&
          this.player.grounded &&
          !this.hasSolidHeadroom(this.player.x, stepY)
        ) {
          this.player.y = stepY;
        } else {
          this.player.x = (leftSubCol + 1) * SUB_SIZE;
        }
      }
    } else if (this.player.vx > 0) {
      let blockedCount = 0;
      for (let sr = topSubRow; sr <= botSubRow; sr++) {
        if (isSubCellSolid(this.rows, sr, rightSubCol)) {
          blockedCount++;
        }
      }

      if (blockedCount > 0) {
        const lowestClearRow = botSubRow - blockedCount + 1;
        let onlyBottomBlocked = true;
        for (let sr = topSubRow; sr < lowestClearRow; sr++) {
          if (isSubCellSolid(this.rows, sr, rightSubCol)) {
            onlyBottomBlocked = false;
            break;
          }
        }
        const stepY = lowestClearRow * SUB_SIZE - PLAYER_HEIGHT;
        if (
          blockedCount <= 2 &&
          onlyBottomBlocked &&
          this.player.grounded &&
          !this.hasSolidHeadroom(this.player.x, stepY)
        ) {
          this.player.y = stepY;
        } else {
          this.player.x = rightSubCol * SUB_SIZE - PLAYER_WIDTH;
        }
      }
    }
  }

  private hasSolidHeadroom(px: number, py: number): boolean {
    const leftSubCol = Math.floor((px + 2) / SUB_SIZE);
    const rightSubCol = Math.floor((px + PLAYER_WIDTH - 2) / SUB_SIZE);
    const topSubRow = Math.floor(py / SUB_SIZE);
    for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
      if (isSubCellSolid(this.rows, topSubRow, sc)) return true;
    }
    return false;
  }

  private resolveVerticalCollisions(): void {
    this.player.grounded = false;
    const leftSubCol = Math.floor((this.player.x + 3) / SUB_SIZE);
    const rightSubCol = Math.floor((this.player.x + PLAYER_WIDTH - 3) / SUB_SIZE);
    const topSubRow = Math.floor(this.player.y / SUB_SIZE);
    const botSubRow = Math.floor((this.player.y + PLAYER_HEIGHT) / SUB_SIZE);

    if (this.player.vy >= 0) {
      for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
        if (isSubCellSolid(this.rows, botSubRow, sc)) {
          this.player.y = botSubRow * SUB_SIZE - PLAYER_HEIGHT;
          this.player.vy = 0;
          this.player.grounded = true;
          return;
        }
      }
    } else {
      for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
        if (isSubCellSolid(this.rows, topSubRow, sc)) {
          this.player.y = (topSubRow + 1) * SUB_SIZE;
          this.player.vy = 0;
          return;
        }
      }
    }
  }

  private updateKeyboardAimAngle(): void {
    const moveDir = (this.controls.right ? 1 : 0) - (this.controls.left ? 1 : 0);
    if (this.controls.down && moveDir !== 0) {
      this.player.aimAngle = moveDir > 0 ? Math.PI * 0.25 : Math.PI * 0.75;
    } else if (this.controls.down) {
      this.player.aimAngle = Math.PI * 0.5;
    } else if (moveDir < 0) {
      this.player.aimAngle = Math.PI;
    } else if (moveDir > 0) {
      this.player.aimAngle = 0;
    } else {
      this.player.aimAngle = Math.PI * 0.5;
    }
  }

  private canBreachSolids(): boolean {
    return (
      this.goldRushTimer > 0 ||
      (this.moonshineTimer > 0 && this.sharpEdgeTimer > 0)
    );
  }

  private canDigTile(type: Tile['type']): boolean {
    if (isDestructibleTile(type)) return true;
    return this.canBreachSolids() && isSolidTile(type);
  }

  private isTargetableTile(tile: Tile | undefined): boolean {
    if (!tile) return false;
    return this.canDigTile(tile.type) || isDestructibleEmptyDecor(tile.decor);
  }

  private computeAimTarget(): AimTarget | null {
    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;
    const radius = POWER_BRUSH_RADIUS;

    if (this.touchStick.active) {
      const dx = this.touchStick.currentX - this.touchStick.anchorX;
      const dy = this.touchStick.currentY - this.touchStick.anchorY;
      const dist = Math.hypot(dx, dy);
      const isDigging = dist >= 10;
      const angle = isDigging ? Math.atan2(dy, dx) : this.player.aimAngle;
      if (isDigging) {
        this.player.aimAngle = angle;
      }
      const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * 28));
      const brushY = Math.max(8, py + Math.sin(angle) * 28);
      const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
      const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
      const tile = this.rows[row]?.[col];

      return {
        brushX,
        brushY,
        radius,
        row,
        col,
        isDigging,
        isDestructible: this.isTargetableTile(tile),
        inRange: true,
      };
    }

    if (this.controlMode === 'keyboard') {
      this.updateKeyboardAimAngle();
      const angle = this.player.aimAngle;
      const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * 28));
      const brushY = Math.max(8, py + Math.sin(angle) * 28);
      const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
      const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
      const tile = this.rows[row]?.[col];
      const isDigging =
        this.controls.down ||
        this.controls.left ||
        this.controls.right ||
        this.controls.powerDig;

      return {
        brushX,
        brushY,
        radius,
        row,
        col,
        isDigging,
        isDestructible: this.isTargetableTile(tile),
        inRange: true,
      };
    }

    if (!this.pointer.active) return null;

    const worldX = this.pointer.canvasX + this.cameraX;
    const worldY = this.pointer.canvasY + this.cameraY;

    const dx = worldX - px;
    const dy = worldY - py;
    const angle = Math.atan2(dy, dx);
    this.player.aimAngle = angle;

    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(SHOVEL_REACH, Math.max(14, dist));
    const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * clampedDist));
    const brushY = Math.max(8, py + Math.sin(angle) * clampedDist);

    const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
    const tile = this.rows[row]?.[col];

    return {
      brushX,
      brushY,
      radius,
      row,
      col,
      isDigging: this.pointer.down,
      isDestructible: this.isTargetableTile(tile),
      inRange: true,
    };
  }

  private handleDigging(_dt: number): void {
    if (this.shockTimer > 0) return;
    const aimTarget = this.computeAimTarget();
    if (this.digCooldown > 0) return;

    const isMousePower = this.controlMode === 'mouse_keyboard' && this.pointer.powerQueued;
    const isKeyPower = this.powerQueued || this.controls.powerDig;
    const isPower = isMousePower || isKeyPower;
    this.powerQueued = false;
    this.pointer.powerQueued = false;

    const isSuperTrip = this.isEnlightenedActive();
    const hasMoonshineSpeed = this.moonshineTimer > 0;
    const damage = this.sharpEdgeTimer > 0 ? 3 : 2;
    const baseCooldown = this.sharpEdgeTimer > 0 ? 0.09 : DIG_COOLDOWN;
    const cooldown = isSuperTrip
      ? baseCooldown * 0.6
      : hasMoonshineSpeed
      ? baseCooldown * 0.72
      : baseCooldown;
    const radius = POWER_BRUSH_RADIUS;

    // 0. Touch-drag or mouse hold-click directional carving (always clamped to shovel reach around Rick)
    let didSwingInAir = false;
    const isTouchDig = this.touchStick.active && aimTarget?.isDigging;
    if (
      aimTarget &&
      (isTouchDig ||
        (this.controlMode === 'mouse_keyboard' && (this.pointer.down || isMousePower)))
    ) {
      this.player.facing =
        aimTarget.brushX >= this.player.x + PLAYER_WIDTH / 2 ? 1 : -1;
      if (this.carveBrushAt(aimTarget.brushX, aimTarget.brushY, radius, damage, isPower, cooldown)) {
        return;
      }
      didSwingInAir = true;
    }

    // 1. Keyboard directional digging: Down, Left, Right, Diagonal (S+A/D), or Space Power Strike
    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;

    if (this.controls.down || this.controls.left || this.controls.right || isKeyPower) {
      if (this.controlMode === 'keyboard' || !this.pointer.active) {
        this.updateKeyboardAimAngle();
      }
      const bx = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(this.player.aimAngle) * 28));
      const by = Math.max(8, py + Math.sin(this.player.aimAngle) * 28);
      if (this.carveBrushAt(bx, by, radius, damage, isPower, cooldown)) {
        return;
      }
      // Only play empty-air swing sound/animation on explicit downward/power swings (avoid spam while walking)
      if (this.controls.down || isKeyPower) {
        didSwingInAir = true;
      }
    }

    if (didSwingInAir) {
      this.digCooldown = cooldown;
      this.player.digSwingTimer = 0.17;
      soundFx.playSwing(isPower, this.sharpEdgeTimer > 0);
    }
  }

  private carveBrushAt(
    brushX: number,
    brushY: number,
    radius: number,
    damage: number,
    isPower: boolean,
    cooldown: number
  ): boolean {
    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;
    const sweepRadius = POWER_SWEEP_RADIUS;
    const aimAngle = this.player.aimAngle;

    const minRow = Math.max(
      0,
      Math.floor(Math.min(brushY - radius, py - sweepRadius) / TILE_SIZE)
    );
    const maxRow = Math.min(
      this.rows.length - 1,
      Math.floor(Math.max(brushY + radius, py + sweepRadius) / TILE_SIZE)
    );
    const minCol = Math.max(
      0,
      Math.floor(Math.min(brushX - radius, px - sweepRadius) / TILE_SIZE)
    );
    const maxCol = Math.min(
      GRID_COLS - 1,
      Math.floor(Math.max(brushX + radius, px + sweepRadius) / TILE_SIZE)
    );

    let hitAnything = false;
    let totalCarvedSubCells = 0;
    let hitDiscreteProp: { row: number; col: number; distSq: number } | null = null;
    let hitIndestructible = false;
    let primaryMaterial: DigMaterial = 'dirt';
    let primaryColor = '#6b4c35';

    const maxPropReach = SHOVEL_REACH + TILE_SIZE * 0.7;
    const maxBrushPropDist = radius + TILE_SIZE * 0.45;
    const aimCos = Math.cos(aimAngle);
    const aimSin = Math.sin(aimAngle);

    for (let r = minRow; r <= maxRow; r++) {
      const row = this.rows[r];
      if (!row) continue;

      for (let c = minCol; c <= maxCol; c++) {
        const tile = row[c];
        if (!tile) continue;

        // Allow striking a Bore Charge directly with the shovel/jackhammer to launch it in that direction
        if (tile.type === 'bore_bomb') {
          const propCx = c * TILE_SIZE + TILE_SIZE / 2;
          const propCy = r * TILE_SIZE + TILE_SIZE / 2;
          if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + 16) {
            const isGolden = Boolean(tile.goldRushBonus) || this.goldRushTimer > 0;
            row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
            const { dirRow, dirCol } = quantize4WayDirection(propCx - px, propCy - py);
            this.detonateBoreBomb(r, c, isGolden, 0, dirRow, dirCol);
            this.digCooldown = cooldown;
            this.player.digSwingTimer = 0.17;
            return true;
          }
          continue;
        }

        // Allow digging/breaking any floor-sitting gag artifact/formation (Saddam, Vesuvius ash cast, skeleton hand)
        if (isDestructibleEmptyDecor(tile.decor)) {
          const propCx = c * TILE_SIZE + TILE_SIZE / 2;
          const propCy = r * TILE_SIZE + TILE_SIZE * 0.72;
          if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + 14) {
            const debColor = getDecorParticleColor(tile.decor);
            hitAnything = true;
            primaryMaterial = 'stone';
            primaryColor = debColor;
            tile.hp = Math.max(0, tile.hp - damage);
            if (tile.hp <= 0) {
              row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
              this.obstaclesCleared++;
              this.score += 35;
              this.comboTimer = 1.65;
              this.spawnParticles(propCx, propCy, debColor, 8);
            }
          }
          continue;
        }

        if (!isSolidTile(tile.type)) continue;

        if (isBrushCarvableTile(tile.type)) {
          // Verify the brush/180-deg shovel sweep actually touches an active sub-cell
          if (
            !this.brushOverlapsActiveSubCell(
              tile,
              r,
              c,
              brushX,
              brushY,
              radius,
              px,
              py,
              aimAngle,
              sweepRadius
            )
          ) {
            continue;
          }

          hitAnything = true;
          primaryMaterial = this.materialForTile(tile.type);
          primaryColor = this.colorForTile(tile.type);

          if (tile.hp > 0) {
            tile.hp -= damage;
          }

          if (tile.hp <= 0) {
            const carved = carveSubMaskSweep(
              tile,
              r,
              c,
              brushX,
              brushY,
              radius,
              px,
              py,
              aimAngle,
              sweepRadius
            );
            totalCarvedSubCells += carved;

            if (tile.subMask === 0) {
              this.breakTile(r, c, tile);
            } else if (carved > 0) {
              const firstCarve = !tile.playerDug;
              tile.playerDug = true;
              this.score += carved * 2;
              this.comboTimer = 1.65;
              if (firstCarve && isEarthTileType(tile.type)) {
                this.maybeUnearthCritter(r, c);
              }
              this.collapseFloatingCoffinsInRegion(r - 1, r, c - 1, c + 1);
            }
          }
        } else if (this.canDigTile(tile.type)) {
          const propCx = c * TILE_SIZE + TILE_SIZE / 2;
          const propCy = r * TILE_SIZE + TILE_SIZE / 2;
          const relX = propCx - px;
          const relY = propCy - py;
          const brushDist = Math.hypot(propCx - brushX, propCy - brushY);
          const forwardDot = relX * aimCos + relY * aimSin;
          if (
            Math.hypot(relX, relY) <= maxPropReach &&
            brushDist <= maxBrushPropDist &&
            forwardDot >= -8
          ) {
            const dSq = brushDist * brushDist;
            if (!hitDiscreteProp || dSq < hitDiscreteProp.distSq) {
              hitDiscreteProp = { row: r, col: c, distSq: dSq };
            }
          }
        } else {
          // Only clang indestructible props inside the main brush circle
          const propCx = c * TILE_SIZE + TILE_SIZE / 2;
          const propCy = r * TILE_SIZE + TILE_SIZE / 2;
          if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + TILE_SIZE * 0.45) {
            hitIndestructible = true;
            if (tile.type === 'shock_relic') {
              this.armShockRelic(tile, r, c);
            }
          }
        }
      }
    }

    const hitPropIsDynamite =
      hitDiscreteProp !== null &&
      this.rows[hitDiscreteProp.row]?.[hitDiscreteProp.col]?.type === 'dynamite';
    const shouldSwingDiscrete =
      hitDiscreteProp !== null &&
      (totalCarvedSubCells === 0 ||
        ((this.canBreachSolids() || (this.isFullImmortal() && hitPropIsDynamite)) &&
          Math.sqrt(hitDiscreteProp.distSq) <= radius + TILE_SIZE * 0.4));

    if (hitAnything) {
      this.digCooldown = cooldown;
      this.player.digSwingTimer = 0.17;
      if (!shouldSwingDiscrete) {
        if (this.sharpEdgeTimer > 0) {
          soundFx.playJackhammer();
          this.shakeAmount = Math.max(this.shakeAmount, 2.4);
        } else {
          soundFx.playDig(primaryMaterial);
          if (primaryMaterial === 'stone' || primaryMaterial === 'root') {
            this.shakeAmount = Math.max(this.shakeAmount, 1.8);
          }
        }
      }
      this.spawnParticles(brushX, brushY, primaryColor, totalCarvedSubCells > 0 ? 7 : 4);
      if (shouldSwingDiscrete && hitDiscreteProp) {
        this.swingAtTile(hitDiscreteProp.row, hitDiscreteProp.col, damage, isPower, cooldown);
      }
      return true;
    }

    if (shouldSwingDiscrete && hitDiscreteProp) {
      this.swingAtTile(hitDiscreteProp.row, hitDiscreteProp.col, damage, isPower, cooldown);
      return true;
    }

    if (hitIndestructible) {
      this.digCooldown = cooldown;
      this.player.digSwingTimer = 0.17;
      soundFx.playDig('clang');
      this.spawnParticles(brushX, brushY, '#94a3b8', 5);
      if (isPower) this.shakeAmount = Math.max(this.shakeAmount, 3);
      return true;
    }

    return false;
  }

  private brushOverlapsActiveSubCell(
    tile: Tile,
    tileRow: number,
    tileCol: number,
    brushX: number,
    brushY: number,
    radius: number,
    originX: number,
    originY: number,
    aimAngle: number,
    sweepRadius: number
  ): boolean {
    const mask = tile.subMask ?? 0xffff;
    const baseX = tileCol * TILE_SIZE;
    const baseY = tileRow * TILE_SIZE;
    const aimCos = Math.cos(aimAngle);
    const aimSin = Math.sin(aimAngle);

    for (let sr = 0; sr < SUB_RES; sr++) {
      const cy = baseY + (sr + 0.5) * SUB_SIZE;
      for (let sc = 0; sc < SUB_RES; sc++) {
        if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;
        const cx = baseX + (sc + 0.5) * SUB_SIZE;
        if (
          isPointInShovelSweep(
            cx,
            cy,
            brushX,
            brushY,
            radius,
            originX,
            originY,
            aimCos,
            aimSin,
            sweepRadius
          )
        ) {
          return true;
        }
      }
    }
    return false;
  }

  private swingAtTile(
    row: number,
    col: number,
    damage: number,
    isPower: boolean,
    cooldown: number
  ): void {
    const tile = this.rows[row]?.[col];
    if (!tile) return;

    this.digCooldown = cooldown;
    this.player.digSwingTimer = 0.17;

    if (!this.canDigTile(tile.type)) {
      soundFx.playDig('clang');
      this.spawnParticles(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + TILE_SIZE / 2, '#94a3b8', 5);
      if (tile.type === 'shock_relic') {
        this.armShockRelic(tile, row, col);
      }
      if (isPower) this.shakeAmount = Math.max(this.shakeAmount, 3);
      return;
    }

    // Trigger dynamite: instant blast only during Gold Rush or Enlightened; timed fuse normally (including solo Moonshine)
    if (tile.type === 'dynamite') {
      if (this.isFullImmortal()) {
        this.detonateDynamite(row, col, 0);
        return;
      }
      if (tile.fuseTimer === undefined) {
        tile.fuseTimer = 1.05;
        soundFx.playFuseHiss();
        this.addFloatingText(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE, 'FUSE LIT!', '#f97316');
      }
      return;
    }

    // During Gold Rush OR Moonshine + Jackhammer, Rick tears straight through pipes, bedrock & crypt bricks
    if (!isDestructibleTile(tile.type) && this.canBreachSolids()) {
      soundFx.playJackhammer();
      this.shakeAmount = Math.max(this.shakeAmount, 4.2);
      const cx = col * TILE_SIZE + TILE_SIZE / 2;
      const cy = row * TILE_SIZE + TILE_SIZE / 2;
      this.spawnParticles(cx, cy, this.goldRushTimer > 0 ? '#fde047' : '#34d399', 8);
      this.breakTile(row, col, tile);
      return;
    }

    tile.hp -= damage;
    if (this.sharpEdgeTimer > 0) {
      soundFx.playJackhammer();
      this.shakeAmount = Math.max(this.shakeAmount, 2.4);
    } else {
      soundFx.playDig(this.materialForTile(tile.type));
      if (tile.type !== 'dirt' && tile.type !== 'clay' && tile.type !== 'moss_earth') {
        this.shakeAmount = Math.max(this.shakeAmount, 2.0);
      }
    }

    const cx = col * TILE_SIZE + TILE_SIZE / 2;
    const cy = row * TILE_SIZE + TILE_SIZE / 2;
    this.spawnParticles(cx, cy, this.colorForTile(tile.type), isPower ? 10 : 6);

    if (tile.hp <= 0) {
      this.breakTile(row, col, tile);
    }
  }

  private breakTile(row: number, col: number, tile: Tile): void {
    const cx = col * TILE_SIZE + TILE_SIZE / 2;
    const cy = row * TILE_SIZE + TILE_SIZE / 2;

    this.rows[row][col] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
    this.obstaclesCleared++;
    this.combo = Math.min(8, this.combo + 1);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1.65;

    let points = 10;
    if (tile.type === 'root') {
      points = 25;
      this.addFloatingText(cx, cy, 'ROOT SNAPPED!', '#d97706');
    } else if (tile.type === 'coffin') {
      points = 50;
      this.coffinsSmashed++;
      if (this.mobAlerted && Math.random() < 0.35) {
        this.triggerMobBark('coffin', 'angry', 2.6);
      }
      const roll = Math.random();
      if (roll < 0.35) {
        points += 75;
        this.addFloatingText(cx, cy, 'GOLD TEETH +125', '#fbbf24');
        this.addGoldRushCharge(GOLD_RUSH_GOLD_TEETH_CHARGE);
      } else if (roll < 0.55) {
        points += 80;
        this.addFloatingText(cx, cy, 'SPOOKED SKELETON +130', '#e2e8f0');
        this.addGoldRushCharge(GOLD_RUSH_COFFIN_CHARGE);
      } else {
        this.addFloatingText(cx, cy, 'COFFIN SMASHED!', '#ca8a04');
        this.addGoldRushCharge(GOLD_RUSH_COFFIN_CHARGE);
      }
    } else if (tile.type === 'rock') {
      points = 30;
    } else if (tile.type === 'moss_earth') {
      points = 25;
    } else if (tile.type === 'ruin_stone') {
      points = 35;
    } else if (tile.type === 'hellstone') {
      points = 45;
    } else if (tile.type === 'tar_oil') {
      points = 50;
      this.triggerTarBlindness(cx, cy, true);
    } else if (tile.type === 'boulder') {
      points = 60;
      this.addFloatingText(cx, cy, 'BEDROCK CRUSHED!', '#fde047');
    } else if (tile.type === 'pipe' || tile.type === 'steam_pipe') {
      points = 60;
      this.addFloatingText(cx, cy, 'PIPE SHREDDED!', '#fde047');
    } else if (tile.type === 'crypt_brick') {
      points = 40;
    }

    const rushMult = this.goldRushTimer > 0 ? 2 : 1;
    this.score += points * this.combo * rushMult;
    this.spawnParticles(cx, cy, this.colorForTile(tile.type), 12);

    // Trigger unstable gravel above if unsupported, or drop any freed pickup above
    const above = this.rows[row - 1]?.[col];
    if (above && above.type === 'gravel' && above.fuseTimer === undefined) {
      above.fuseTimer = 0.45;
    } else if (above && isPickupTileType(above.type)) {
      this.releaseUnsupportedPickupsInRegion(row - 1, row - 1, col, col, false);
    }

    // Occasionally unearth a startled burrowing critter from freshly dug earth!
    if (!tile.playerDug && isEarthTileType(tile.type)) {
      this.maybeUnearthCritter(row, col);
    }

    this.collapseFloatingCoffinsInRegion(row - 1, row + 1, col - 1, col + 1);
  }

  private collectPickup(
    type: PickupTileType,
    worldX: number,
    worldY: number,
    gridRow: number,
    gridCol: number,
    isGolden: boolean
  ): void {
    if (type === 'loot') {
      const rushMult = this.goldRushTimer > 0 ? 2 : 1;
      const gain = 100 * this.combo * rushMult;
      this.score += gain;
      soundFx.playPickup('loot');

      let clutchLabel = '';
      if (this.goldRushTimer > 0 && this.goldRushTimer < GOLD_RUSH_CLUTCH_WINDOW) {
        const nextTimer = Math.min(
          GOLD_RUSH_CLUTCH_WINDOW,
          this.goldRushTimer + GOLD_RUSH_CLUTCH_EXTEND
        );
        const added = nextTimer - this.goldRushTimer;
        if (added > 0.001) {
          this.goldRushTimer = nextTimer;
          this.sharpEdgeTimer = Math.max(this.sharpEdgeTimer, nextTimer);
          clutchLabel = ` +${added.toFixed(1)}s`;
          this.spawnParticles(worldX, worldY, '#fde047', 6);
        }
      }

      this.addFloatingText(worldX, worldY - 12, `+${gain}${clutchLabel}`, '#fbbf24');
      this.addGoldRushCharge(GOLD_RUSH_LOOT_CHARGE);
    } else if (type === 'sharp_edge') {
      this.sharpEdgeTimer = Math.max(this.sharpEdgeTimer, SHARP_EDGE_DURATION);
      soundFx.playPickup('buff');
      this.addFloatingText(worldX, worldY - 12, 'JACKHAMMER!', '#fb923c');
    } else if (type === 'lantern_flare') {
      if (this.storedFlares < MAX_STORED_FLARES) {
        this.storedFlares++;
        soundFx.playPickup('flare');
        this.spawnParticles(worldX, worldY, '#fb923c', 8);
        this.addFloatingText(
          worldX,
          worldY - 12,
          `FLARE STORED (${this.storedFlares}/${MAX_STORED_FLARES})`,
          '#fdba74'
        );
        this.emitHud();
      } else {
        this.launchFlare(worldX, worldY, 'MAX FLARES! FLARE AWAY!');
      }
    } else if (type === 'bore_bomb') {
      const px = this.player.x + PLAYER_WIDTH / 2;
      const py = this.player.y + PLAYER_HEIGHT / 2;
      const dx = worldX - px;
      const dy = worldY - py;
      const { dirRow, dirCol } =
        Math.hypot(dx, dy) >= 4
          ? quantize4WayDirection(dx, dy)
          : quantize4WayDirection(Math.cos(this.player.aimAngle), Math.sin(this.player.aimAngle));
      this.detonateBoreBomb(gridRow, gridCol, isGolden, 0, dirRow, dirCol);
    } else if (type === 'moonshine') {
      if (this.hangoverTimer > 0 && !this.isEnlightenedActive()) {
        this.triggerHangoverPuke(worldX, worldY);
        return;
      }
      const wasEnlightened = this.isEnlightenedActive();
      const hadNausea = this.nauseaTimer > 0 || wasEnlightened;
      const combinedDuration = hadNausea
        ? Math.max(this.moonshineTimer, this.nauseaTimer, ENLIGHTENED_DURATION)
        : Math.max(this.moonshineTimer, MOONSHINE_DURATION);
      this.moonshineTimer = combinedDuration;
      soundFx.playMoonshine();
      this.spawnParticles(worldX, worldY, '#34d399', 14);
      if (hadNausea) {
        this.suspicion = 0;
        this.nauseaTimer = combinedDuration;
        this.enlightenedActive = true;
        this.handleEnlightenedFusionOrChain(worldX, worldY, 'moonshine', wasEnlightened);
      } else {
        this.moonshineGrace = true;
        this.addFloatingText(
          worldX,
          worldY - 14,
          'MOONSHINE! FAST DIG + 1-HIT GRACE!',
          '#34d399'
        );
      }
    } else if (type === 'mushroom') {
      if (this.hangoverTimer > 0 && !this.isEnlightenedActive()) {
        this.triggerHangoverPuke(worldX, worldY);
        return;
      }
      soundFx.playMushroomNausea();
      this.spawnParticles(worldX, worldY, '#a3e635', 10);
      this.spawnParticles(worldX, worldY, '#a855f7', 8);
      const wasEnlightened = this.isEnlightenedActive();
      if (this.moonshineTimer > 0 || wasEnlightened) {
        // Eternal Enlightened state: picking up either mushroom or moonshine refreshes both timers
        const tripDuration = Math.max(this.moonshineTimer, this.nauseaTimer, ENLIGHTENED_DURATION);
        this.moonshineTimer = tripDuration;
        this.nauseaTimer = tripDuration;
        this.enlightenedActive = true;
        this.handleEnlightenedFusionOrChain(worldX, worldY, 'mushroom', wasEnlightened);
      } else {
        this.nauseaTimer = Math.max(this.nauseaTimer, NAUSEA_DURATION);
        this.addFloatingText(
          worldX,
          worldY - 14,
          'GROGGY SPORES! NAUSEA!',
          '#a3e635'
        );
      }
    }
  }

  private triggerHangoverPuke(worldX: number, worldY: number): void {
    this.pukeTimer = 0.85;
    this.shakeAmount = Math.max(this.shakeAmount, 3);
    soundFx.playPuke();
    this.emitHud();

    const mouthX = this.player.x + PLAYER_WIDTH / 2 + this.player.facing * 9;
    const mouthY = this.player.y + PLAYER_HEIGHT / 2 - 4;
    for (let i = 0; i < 16; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const forward = 70 + Math.random() * 140;
      const life = 0.35 + Math.random() * 0.35;
      this.particles.push({
        x: mouthX,
        y: mouthY,
        vx: this.player.facing * forward + (Math.random() - 0.5) * 35,
        vy: -20 + Math.random() * 75,
        life,
        maxLife: life,
        color: i % 3 === 0 ? '#65a30d' : i % 3 === 1 ? '#84cc16' : '#a16207',
        size: 3 + Math.random() * 4.5,
      });
    }

    this.addFloatingText(worldX, worldY - 14, 'BLEGH!! (NO EFFECT)', '#84cc16');
  }

  private handleEnlightenedFusionOrChain(
    worldX: number,
    worldY: number,
    source: 'moonshine' | 'mushroom',
    alreadyCombined: boolean
  ): void {
    if (!alreadyCombined) {
      this.enlightenedChain = 1;
      soundFx.playEnlightened();
      soundFx.updateStreakChoir(1);
      this.emitHud();
      this.spawnParticles(worldX, worldY, source === 'moonshine' ? '#e879f9' : '#38bdf8', 10);
      this.addFloatingText(
        worldX,
        worldY - 14,
        source === 'moonshine' ? 'MOONSHINE + SHROOMS! ENLIGHTENED!' : 'SHROOMS + BOOZE! ENLIGHTENED!',
        source === 'moonshine' ? '#f472b6' : '#e879f9'
      );
      if (this.goldRushTimer <= 0 && this.goldRushCharge >= 100 && this.isEnlightenedActive()) {
        this.activateGoldRush();
      }
      return;
    }

    const prevChain = this.enlightenedChain;
    this.enlightenedChain = Math.min(
      MAX_ENLIGHTENED_CHAIN,
      Math.max(2, prevChain + 1)
    );
    const tier = getEnlightenedChainTier(this.enlightenedChain);
    const rushMult = this.goldRushTimer > 0 ? 2 : 1;
    const bonus = tier.bonus * rushMult;
    this.score += bonus;

    if (this.enlightenedChain > prevChain) {
      soundFx.playEnlightenedChain(this.enlightenedChain);
      soundFx.updateStreakChoir(this.enlightenedChain);
    } else {
      soundFx.playEnlightened();
    }
    this.emitHud();
    this.spawnParticles(worldX, worldY, tier.color, 14);
    if (this.enlightenedChain >= 4) {
      this.spawnParticles(worldX, worldY, '#ffffff', 8);
    }
    this.addFloatingText(worldX, worldY - 16, `${tier.label} +${bonus}`, tier.color);
    if (this.goldRushTimer <= 0 && this.goldRushCharge >= 100 && this.isEnlightenedActive()) {
      this.activateGoldRush();
    }
  }

  private isBoxOverlappingSubCells(
    left: number,
    top: number,
    right: number,
    bottom: number,
    includeBuriedCollectibles = false
  ): boolean {
    const srFrom = Math.max(0, Math.floor(top / SUB_SIZE));
    const srTo = Math.min(this.rows.length * SUB_RES - 1, Math.floor(bottom / SUB_SIZE));
    const scFrom = Math.max(0, Math.floor(left / SUB_SIZE));
    const scTo = Math.min(GRID_COLS * SUB_RES - 1, Math.floor(right / SUB_SIZE));
    for (let sr = srFrom; sr <= srTo; sr++) {
      for (let sc = scFrom; sc <= scTo; sc++) {
        if (isSubCellSolid(this.rows, sr, sc, includeBuriedCollectibles)) return true;
      }
    }
    return false;
  }

  private releaseUnsupportedPickupsInRegion(
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number,
    withBlastPop: boolean
  ): void {
    const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
    const rEnd = Math.min(this.rows.length - 2, maxRow);
    const cStart = Math.max(0, minCol);
    const cEnd = Math.min(GRID_COLS - 1, maxCol);

    // Scan bottom-up so stacked pickups all cascade downward cleanly
    for (let r = rEnd; r >= rStart; r--) {
      const row = this.rows[r];
      const belowRow = this.rows[r + 1];
      if (!row || !belowRow) continue;

      for (let c = cStart; c <= cEnd; c++) {
        const tile = row[c];
        if (!tile || !isPickupTileType(tile.type)) continue;
        const hasFloorSupport = this.isBoxOverlappingSubCells(
          c * TILE_SIZE + 14,
          (r + 1) * TILE_SIZE,
          c * TILE_SIZE + TILE_SIZE - 14,
          (r + 1) * TILE_SIZE + 2
        );
        if (hasFloorSupport) continue;

        row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        this.fallingPickups.push({
          type: tile.type,
          x: c * TILE_SIZE + TILE_SIZE / 2,
          y: r * TILE_SIZE + TILE_SIZE / 2,
          vx: withBlastPop ? (Math.random() - 0.5) * 75 : (Math.random() - 0.5) * 20,
          vy: withBlastPop ? -75 - Math.random() * 55 : 20,
          rot: 0,
          vrot: (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 4),
          variant: tile.variant,
          goldRushBonus: tile.goldRushBonus,
          goldRushOriginalType: tile.goldRushOriginalType,
        });
      }
    }
  }

  private collapseFloatingCoffinsInRegion(
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number
  ): void {
    const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
    const rEnd = Math.min(this.rows.length - 2, maxRow);
    const cStart = Math.max(1, minCol);
    const cEnd = Math.min(GRID_COLS - 2, maxCol);

    // Scan bottom-up so stacked or newly unbacked coffins settle/collapse in order
    for (let r = rEnd; r >= rStart; r--) {
      const row = this.rows[r];
      const belowRow = this.rows[r + 1];
      if (!row || !belowRow) continue;

      for (let c = cStart; c <= cEnd; c++) {
        const tile = row[c];
        if (!tile || tile.type !== 'coffin') continue;
        if (isBuriedInStratum(this.rows, r, c)) continue;

        const hasFloorSupport = this.isBoxOverlappingSubCells(
          c * TILE_SIZE + 10,
          (r + 1) * TILE_SIZE,
          c * TILE_SIZE + TILE_SIZE - 10,
          (r + 1) * TILE_SIZE + 2,
          true
        );
        if (hasFloorSupport) continue;

        const cx = c * TILE_SIZE + TILE_SIZE / 2;
        const cy = r * TILE_SIZE + TILE_SIZE / 2;
        row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };

        const belowTile = belowRow[c];
        const floorBelow = this.rows[r + 2]?.[c];
        const canDropOneRow =
          belowTile?.type === 'empty' &&
          floorBelow &&
          isSolidTile(floorBelow.type) &&
          this.isBoxOverlappingSubCells(
            c * TILE_SIZE + 10,
            (r + 2) * TILE_SIZE,
            c * TILE_SIZE + TILE_SIZE - 10,
            (r + 2) * TILE_SIZE + 2,
            true
          );

        if (canDropOneRow) {
          belowRow[c] = { ...tile };
          this.spawnParticles(cx, cy + TILE_SIZE * 0.5, '#73411f', 6);
          soundFx.playDig('wood');
        } else {
          this.coffinsSmashed++;
          this.score += 50;
          this.spawnParticles(cx, cy, '#73411f', 10);
          soundFx.playDig('wood');
          this.addFloatingText(cx, cy, 'COFFIN COLLAPSED! +50', '#ca8a04');
        }
      }
    }
  }

  private triggerUnsupportedGravelInRegion(
    minRow: number,
    maxRow: number,
    minCol: number,
    maxCol: number,
    fuseSeconds = 0.42
  ): void {
    const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
    const rEnd = Math.min(this.rows.length - 2, maxRow);
    const cStart = Math.max(0, minCol);
    const cEnd = Math.min(GRID_COLS - 1, maxCol);

    for (let r = rEnd; r >= rStart; r--) {
      const row = this.rows[r];
      if (!row) continue;

      for (let c = cStart; c <= cEnd; c++) {
        const tile = row[c];
        if (!tile || tile.type !== 'gravel' || tile.fuseTimer !== undefined) continue;

        const baseSr = (r + 1) * SUB_RES;
        const baseSc = c * SUB_RES;
        const hasSupportBelow =
          isSubCellSolid(this.rows, baseSr, baseSc + 1) ||
          isSubCellSolid(this.rows, baseSr, baseSc + 2);
        if (!hasSupportBelow) {
          tile.fuseTimer = fuseSeconds;
        }
      }
    }
  }

  private checkTileOverlaps(): void {
    const leftCol = Math.floor((this.player.x + 4) / TILE_SIZE);
    const rightCol = Math.floor((this.player.x + PLAYER_WIDTH - 4) / TILE_SIZE);
    const topRow = Math.floor((this.player.y + 4) / TILE_SIZE);
    const botRow = Math.floor((this.player.y + PLAYER_HEIGHT - 4) / TILE_SIZE);

    let touchingHatch = false;

    for (let r = topRow; r <= botRow; r++) {
      const row = this.rows[r];
      if (!row) continue;

      for (let c = leftCol; c <= rightCol; c++) {
        const tile = row[c];
        if (!tile) continue;

        if (!isSolidTile(tile.type)) {
          tile.playerDug = true;
        }

        if (tile.type === 'escape_hatch') {
          touchingHatch = true;
          continue;
        }

        if (tile.type === 'bounce_cap') {
          const capTop = r * TILE_SIZE + 12;
          if (
            this.player.vy >= -60 &&
            this.player.y + PLAYER_HEIGHT >= capTop &&
            (tile.fuseTimer === undefined || tile.fuseTimer <= 0)
          ) {
            this.player.vy = -590;
            this.player.grounded = false;
            this.player.y = Math.min(this.player.y, r * TILE_SIZE - PLAYER_HEIGHT + 16);
            tile.fuseTimer = 0.26;
            soundFx.playBounce();
            this.spawnParticles(c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + 22, '#60a5fa', 12);
            this.addFloatingText(
              c * TILE_SIZE + TILE_SIZE / 2,
              r * TILE_SIZE + 4,
              'BOING!',
              '#93c5fd'
            );
          }
          continue;
        }

        if (isPickupTileType(tile.type)) {
          const type = tile.type;
          const isGolden = Boolean(tile.goldRushBonus) || this.goldRushTimer > 0;
          row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          this.collectPickup(
            type,
            c * TILE_SIZE + TILE_SIZE / 2,
            r * TILE_SIZE + TILE_SIZE / 2,
            r,
            c,
            isGolden
          );
        }
      }
    }

    this.nearEscapeHatch = touchingHatch;
    this.checkAdjacentTileHazards();
  }

  private checkAdjacentTileHazards(): void {
    const pad = 4;
    const minC = Math.max(0, Math.floor((this.player.x - pad) / TILE_SIZE));
    const maxC = Math.min(GRID_COLS - 1, Math.floor((this.player.x + PLAYER_WIDTH + pad) / TILE_SIZE));
    const minR = Math.max(SURFACE_GROUND_ROW, Math.floor((this.player.y - pad) / TILE_SIZE));
    const maxR = Math.min(
      this.rows.length - 1,
      Math.floor((this.player.y + PLAYER_HEIGHT + pad) / TILE_SIZE)
    );

    for (let r = minR; r <= maxR; r++) {
      const row = this.rows[r];
      if (!row) continue;
      for (let c = minC; c <= maxC; c++) {
        const tile = row[c];
        if (!tile) continue;

        const tileCx = c * TILE_SIZE + TILE_SIZE / 2;
        const tileCy = r * TILE_SIZE + TILE_SIZE / 2;

        if (tile.type === 'tar_oil') {
          this.triggerTarBlindness(tileCx, tileCy, false);
        } else if (tile.type === 'shock_relic') {
          this.armShockRelic(tile, r, c);
        }

        if (tile.fireTimer !== undefined && tile.fireTimer > 0 && isSolidTile(tile.type)) {
          if (!this.isNearSolidSubCells(tile, r, c, pad)) {
            continue;
          }
          if (this.isInvulnerable()) {
            if (this.goldDeflectCooldown <= 0) {
              this.goldDeflectCooldown = 0.25;
              this.spawnParticles(
                this.player.x + PLAYER_WIDTH / 2,
                this.player.y + PLAYER_HEIGHT / 2,
                this.goldRushTimer > 0 ? '#fde047' : '#34d399',
                6
              );
            }
          } else {
            this.finishRun('tar_fire', tileCx, tileCy);
            return;
          }
        }
      }
    }
  }

  private isNearSolidSubCells(tile: Tile, r: number, c: number, pad: number): boolean {
    const mask = tile.subMask ?? SUB_FULL_MASK;
    if (mask === 0) return false;
    const pLeft = this.player.x - pad;
    const pRight = this.player.x + PLAYER_WIDTH + pad;
    const pTop = this.player.y - pad;
    const pBottom = this.player.y + PLAYER_HEIGHT + pad;
    const tx = c * TILE_SIZE;
    const ty = r * TILE_SIZE;
    if (mask === SUB_FULL_MASK) {
      return pRight > tx && pLeft < tx + TILE_SIZE && pBottom > ty && pTop < ty + TILE_SIZE;
    }
    for (let sr = 0; sr < SUB_RES; sr++) {
      for (let sc = 0; sc < SUB_RES; sc++) {
        if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;
        const sx0 = tx + sc * SUB_SIZE;
        const sy0 = ty + sr * SUB_SIZE;
        if (pRight > sx0 && pLeft < sx0 + SUB_SIZE && pBottom > sy0 && pTop < sy0 + SUB_SIZE) {
          return true;
        }
      }
    }
    return false;
  }

  private triggerTarBlindness(x: number, y: number, immediate: boolean): void {
    if (!immediate && this.tarSplashCooldown > 0) return;
    this.tarSplashCooldown = 0.85;
    this.tarBlindTimer = Math.max(this.tarBlindTimer, TAR_BLIND_DURATION);
    soundFx.playTarSplash();
    this.spawnParticles(x, y, '#09090b', 10);
    this.spawnParticles(x, y, '#7c2d12', 5);
    this.addFloatingText(x, y - 16, 'TAR SPLATTER!', '#fb923c');
  }

  private armShockRelic(tile: Tile, r: number, c: number): void {
    if (tile.triggered || tile.fuseTimer !== undefined) return;
    tile.fuseTimer = SHOCK_WINDUP_DURATION;
    soundFx.playShockWindup();
    const cx = c * TILE_SIZE + TILE_SIZE / 2;
    const cy = r * TILE_SIZE + TILE_SIZE / 2;
    this.spawnParticles(cx, cy, '#fde047', 6);
    this.spawnParticles(cx, cy, '#22d3ee', 6);
    this.addFloatingText(cx, cy - 18, 'RELIC CHARGING!', '#fde047');
  }

  private dischargeShockRelic(tile: Tile, r: number, c: number): void {
    tile.fuseTimer = undefined;
    tile.triggered = true;
    const cx = c * TILE_SIZE + TILE_SIZE / 2;
    const cy = r * TILE_SIZE + TILE_SIZE / 2;
    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;
    const dist = Math.hypot(px - cx, py - cy);

    soundFx.playShockZap();
    this.spawnParticles(cx, cy, '#67e8f9', 14);
    this.spawnParticles(cx, cy, '#fde047', 6);
    this.shakeAmount = Math.max(this.shakeAmount, 4.5);

    const inRange = dist <= SHOCK_RADIUS_PX;
    const targetAngle = Math.atan2(py - cy, px - cx);
    this.shockArcs.push({
      x: cx,
      y: cy,
      targetX: inRange ? px : cx + Math.cos(targetAngle) * SHOCK_RADIUS_PX * 0.85,
      targetY: inRange ? py : cy + Math.sin(targetAngle) * SHOCK_RADIUS_PX * 0.85,
      hitPlayer: inRange,
      timer: 0,
      duration: 0.38,
    });

    if (!inRange) return;

    // Ignored during Enlightened and/or Gold Rush
    if (this.isEnlightenedActive() || this.goldRushTimer > 0) {
      this.spawnParticles(px, py, '#fde047', 8);
      this.addFloatingText(px, py - 24, 'SHOCK IGNORED!', '#fde047');
      return;
    }

    this.shockTimer = Math.max(this.shockTimer, SHOCK_STUN_DURATION);
    this.flinchTimer = Math.max(this.flinchTimer, 0.55);
    this.player.vx = 0;
    this.player.vy = 0;
    this.spawnParticles(px, py, '#22d3ee', 14);
    this.addFloatingText(px, py - 26, 'ZAPPED! FROZEN!', '#67e8f9');
  }

  private igniteSurfacesAroundTar(tarRow: number, tarCol: number): void {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const rr = tarRow + dr;
        const cc = tarCol + dc;
        if (rr < SURFACE_GROUND_ROW || cc < 0 || cc >= GRID_COLS) continue;
        if (Math.hypot(dr, dc) > 2.2) continue;

        const target = this.rows[rr]?.[cc];
        if (!target || !isSolidTile(target.type)) continue;
        if (target.type === 'escape_hatch' || target.type === 'tar_oil') continue;

        // Only burn exposed block surfaces bordering open air or carved crater sub-cells
        const hasPartialCarve = target.subMask !== undefined && target.subMask < SUB_FULL_MASK;
        const hasOpenFace =
          hasPartialCarve ||
          !isSolidTile(this.rows[rr - 1]?.[cc]?.type ?? 'empty') ||
          !isSolidTile(this.rows[rr + 1]?.[cc]?.type ?? 'empty') ||
          !isSolidTile(this.rows[rr]?.[cc - 1]?.type ?? 'empty') ||
          !isSolidTile(this.rows[rr]?.[cc + 1]?.type ?? 'empty');

        if (hasOpenFace && (target.subMask ?? SUB_FULL_MASK) !== 0) {
          target.fireTimer = Math.max(target.fireTimer ?? 0, TAR_FIRE_DURATION);
        }
      }
    }
  }

  private updateWorldHazards(dt: number): void {
    // Process staggered Bore Charge chain detonations
    for (let i = this.pendingChainBlasts.length - 1; i >= 0; i--) {
      const pending = this.pendingChainBlasts[i];
      pending.timer -= dt;
      if (pending.timer <= 0) {
        this.pendingChainBlasts.splice(i, 1);
        this.detonateBoreBomb(
          pending.row,
          pending.col,
          pending.golden,
          pending.chainDepth,
          pending.dirRow,
          pending.dirCol
        );
      }
    }

    const firstRow = Math.max(0, Math.floor(this.cameraY / TILE_SIZE) - 4);
    const lastRow = Math.min(
      this.rows.length - 1,
      Math.ceil((this.cameraY + this.viewHeight) / TILE_SIZE) + 4
    );

    const pxCenter = this.player.x + PLAYER_WIDTH / 2;
    const pyCenter = this.player.y + PLAYER_HEIGHT / 2;
    const isHotStreak = this.goldRushTimer > 0 || this.isEnlightenedActive();

    for (let r = firstRow; r <= lastRow; r++) {
      const row = this.rows[r];
      if (!row) continue;

      for (let c = 0; c < GRID_COLS; c++) {
        const tile = row[c];

        // Hot-streak gold magnet: pull exposed loot within range cleanly off ledges into fallingPickups
        if (isHotStreak && tile.type === 'loot') {
          const lx = c * TILE_SIZE + TILE_SIZE / 2;
          const ly = r * TILE_SIZE + TILE_SIZE / 2;
          if (Math.hypot(lx - pxCenter, ly - pyCenter) <= 85) {
            const exposed =
              Boolean(tile.playerDug) ||
              !isSolidTile(row[c - 1]?.type ?? 'empty') ||
              !isSolidTile(row[c + 1]?.type ?? 'empty') ||
              !isSolidTile(this.rows[r - 1]?.[c]?.type ?? 'empty') ||
              !isSolidTile(this.rows[r + 1]?.[c]?.type ?? 'empty');
            if (exposed) {
              row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
              this.fallingPickups.push({
                type: 'loot',
                x: lx,
                y: ly,
                vx: 0,
                vy: 0,
                rot: 0,
                vrot: (Math.random() - 0.5) * 6,
                variant: tile.variant,
                settled: false,
                goldRushBonus: tile.goldRushBonus,
                goldRushOriginalType: tile.goldRushOriginalType,
              });
              continue;
            }
          }
        }

        // Bouncy mushroom squish recovery timer
        if (tile.type === 'bounce_cap' && tile.fuseTimer !== undefined) {
          tile.fuseTimer -= dt;
          if (tile.fuseTimer <= 0) {
            tile.fuseTimer = undefined;
          }
        }

        // Ancient Ruins shock relic wind-up countdown
        if (tile.type === 'shock_relic' && tile.fuseTimer !== undefined) {
          tile.fuseTimer -= dt;
          if (tile.fuseTimer <= 0) {
            this.dischargeShockRelic(tile, r, c);
          }
        }

        // Surface fire timer from TNT-ignited Infernal Core tar
        if (tile.fireTimer !== undefined) {
          tile.fireTimer -= dt;
          const mask = tile.subMask ?? SUB_FULL_MASK;
          if (tile.fireTimer <= 0 || !isSolidTile(tile.type) || mask === 0) {
            tile.fireTimer = undefined;
          } else if (Math.random() < dt * 2.2 && this.particles.length < MAX_PARTICLES) {
            // Spawn ember sparks directly from an actual solid sub-cell instead of carved empty air
            let pickedBit = -1;
            if (mask === SUB_FULL_MASK) {
              pickedBit = Math.floor(Math.random() * 4);
            } else {
              for (let tryIdx = 0; tryIdx < 6; tryIdx++) {
                const bit = Math.floor(Math.random() * 16);
                if ((mask >> bit) & 1) {
                  pickedBit = bit;
                  break;
                }
              }
            }
            if (pickedBit >= 0) {
              const sr = Math.floor(pickedBit / SUB_RES);
              const sc = pickedBit % SUB_RES;
              this.spawnParticles(
                c * TILE_SIZE + sc * SUB_SIZE + SUB_SIZE * 0.5,
                r * TILE_SIZE + sr * SUB_SIZE + 2,
                Math.random() < 0.5 ? '#f97316' : '#fbbf24',
                1
              );
            }
          }
        }

        // Dynamite fuse countdown
        if (tile.type === 'dynamite' && tile.fuseTimer !== undefined) {
          tile.fuseTimer -= dt;
          if (tile.fuseTimer <= 0) {
            this.detonateDynamite(r, c, tile.chainDepth ?? 0);
            if (this.phase !== 'playing') return;
          }
        }

        // Unstable gravel collapse countdown
        if (tile.type === 'gravel' && tile.fuseTimer !== undefined) {
          tile.fuseTimer -= dt;
          if (tile.fuseTimer <= 0) {
            row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0 };
            soundFx.playGravelCrumble();
            this.fallingRubble.push({
              x: c * TILE_SIZE + TILE_SIZE / 2,
              y: r * TILE_SIZE + TILE_SIZE / 2,
              vy: 90,
            });
            const above = this.rows[r - 1]?.[c];
            if (above && above.type === 'gravel' && above.fuseTimer === undefined) {
              above.fuseTimer = 0.25;
            } else if (above && isPickupTileType(above.type)) {
              this.releaseUnsupportedPickupsInRegion(r - 1, r - 1, c, c, false);
            }
            this.collapseFloatingCoffinsInRegion(r - 1, r, c - 1, c + 1);
          }
        }

        // Steam pipe jets (venting in this pipe's randomized direction whenever that side is free)
        if (tile.type === 'steam_pipe') {
          const cycle = (this.time + (tile.steamPhase ?? 0)) % 3.4;
          const erupting = cycle >= 2.4;
          if (erupting) {
            const openDirs = getSteamPipeActiveDirections(this.rows, r, c);
            const tileCx = c * TILE_SIZE + TILE_SIZE / 2;
            const tileCy = r * TILE_SIZE + TILE_SIZE / 2;
            const halfW = 14;
            if (Math.hypot(tileCx - pxCenter, tileCy - pyCenter) < 260) {
              soundFx.playSteamVent(false);
            }

            for (const dir of openDirs) {
              const reach = getSteamJetReachPx(this.rows, r, c, dir);
              if (reach <= 0) continue;

              let jetLeft = tileCx - halfW;
              let jetRight = tileCx + halfW;
              let jetTop = tileCy - halfW;
              let jetBottom = tileCy + halfW;

              if (dir === 'up') {
                jetTop = r * TILE_SIZE - reach;
                jetBottom = r * TILE_SIZE + 12;
              } else if (dir === 'down') {
                jetTop = (r + 1) * TILE_SIZE - 12;
                jetBottom = (r + 1) * TILE_SIZE + reach;
              } else if (dir === 'left') {
                jetLeft = c * TILE_SIZE - reach;
                jetRight = c * TILE_SIZE + 12;
              } else {
                jetLeft = (c + 1) * TILE_SIZE - 12;
                jetRight = (c + 1) * TILE_SIZE + reach;
              }

              if (
                pxCenter >= jetLeft &&
                pxCenter <= jetRight &&
                pyCenter >= jetTop &&
                pyCenter <= jetBottom
              ) {
                if (this.isInvulnerable()) {
                  if (this.goldDeflectCooldown <= 0) {
                    this.goldDeflectCooldown = 0.25;
                    this.spawnParticles(
                      pxCenter,
                      pyCenter,
                      this.goldRushTimer > 0 ? '#fde047' : '#34d399',
                      6
                    );
                  }
                } else {
                  this.finishRun('steam_pipe');
                  return;
                }
              }
            }
          }
        }
      }
    }

    // Update falling rubble pebbles
    for (let i = this.fallingRubble.length - 1; i >= 0; i--) {
      const rubble = this.fallingRubble[i];
      rubble.vy = Math.min(540, rubble.vy + 760 * dt);
      rubble.x += (rubble.vx ?? 0) * dt;
      rubble.y += rubble.vy * dt;

      const dist = Math.hypot(rubble.x - pxCenter, rubble.y - pyCenter);
      if (dist < 22 && !rubble.bounced) {
        if (this.isInvulnerable()) {
          const pingColor = this.goldRushTimer > 0 ? '#fde047' : '#34d399';
          rubble.bounced = true;
          rubble.vy = -250;
          rubble.vx = (rubble.x >= pxCenter ? 1 : -1) * (135 + Math.random() * 80);
          soundFx.playDig('clang');
          this.spawnParticles(rubble.x, rubble.y, pingColor, 8);
          if (this.goldDeflectCooldown <= 0) {
            this.goldDeflectCooldown = 0.35;
            this.addFloatingText(pxCenter, this.player.y - 16, 'PING!', pingColor);
          }
          continue;
        }
        this.finishRun('falling_rubble', rubble.x, rubble.y);
        if ((this.phase as GamePhase) === 'playing') {
          rubble.bounced = true;
          rubble.vy = -250;
          rubble.vx = (rubble.x >= pxCenter ? 1 : -1) * (135 + Math.random() * 80);
        } else {
          return;
        }
      }

      for (const cr of this.critters) {
        if (
          cr.squishedTimer === undefined &&
          Math.abs(rubble.x - cr.x) < 18 &&
          rubble.y >= cr.y - 20 &&
          rubble.y <= cr.y + 6
        ) {
          this.crushCritter(cr, 'CRUSHED!', 40);
        }
      }

      const rSubRow = Math.floor(rubble.y / SUB_SIZE);
      const rSubCol = Math.floor(rubble.x / SUB_SIZE);
      if (
        isSubCellSolid(this.rows, rSubRow, rSubCol) ||
        rubble.y > this.cameraY + this.viewHeight + 120 ||
        rubble.x < -20 ||
        rubble.x > PLAYFIELD_WIDTH + 20
      ) {
        if (isSubCellSolid(this.rows, rSubRow, rSubCol) && Math.abs(rubble.y - pyCenter) < 360) {
          soundFx.playGravelCrumble();
        }
        this.spawnParticles(rubble.x, rubble.y, '#8b7b6b', 6);
        this.fallingRubble.splice(i, 1);
      }
    }

    // Update freed pickups tumbling down to the crater bottom
    const maxWorldY = (this.rows.length - 1) * TILE_SIZE - 16;
    for (let i = this.fallingPickups.length - 1; i >= 0; i--) {
      const p = this.fallingPickups[i];

      // Cull pickups far above the screen/collapse
      if (p.y < this.cameraY - 320 || (this.mobAlerted && p.y < this.collapseY - 120)) {
        this.fallingPickups.splice(i, 1);
        continue;
      }

      // Hot-streak gold magnet: pull freed coins toward Rick without phasing through solid walls
      if (isHotStreak && p.type === 'loot') {
        const dx = pxCenter - p.x;
        const dy = pyCenter - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 115) {
          if (
            dist < 28 &&
            !this.isBoxOverlappingSubCells(
              Math.min(p.x, pxCenter),
              Math.min(p.y, pyCenter),
              Math.max(p.x, pxCenter),
              Math.max(p.y, pyCenter),
              true
            )
          ) {
            this.fallingPickups.splice(i, 1);
            const gridRow = Math.max(0, Math.min(this.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
            const gridCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
            const isGolden = Boolean(p.goldRushBonus) || this.goldRushTimer > 0;
            this.collectPickup(p.type, p.x, p.y, gridRow, gridCol, isGolden);
            continue;
          }
          const pullSpeed = 540;
          const stepDist = pullSpeed * dt;
          const subSteps = Math.max(1, Math.ceil(stepDist / 6));
          const stepDx = ((dx / dist) * stepDist) / subSteps;
          const stepDy = ((dy / dist) * stepDist) / subSteps;
          let moved = false;
          for (let st = 0; st < subSteps; st++) {
            const tryX = Math.max(TILE_SIZE + 8, Math.min(PLAYFIELD_WIDTH - TILE_SIZE - 8, p.x + stepDx));
            if (!this.isBoxOverlappingSubCells(tryX - 5, p.y - 5, tryX + 5, p.y + 5, true)) {
              p.x = tryX;
              moved = true;
            }
            const tryY = Math.min(maxWorldY, p.y + stepDy);
            if (!this.isBoxOverlappingSubCells(p.x - 5, tryY - 5, p.x + 5, tryY + 5, true)) {
              p.y = tryY;
              moved = true;
            }
          }
          if (moved) {
            p.settled = false;
            p.vx = 0;
            p.vy = 0;
            p.rot += p.vrot * dt;
            continue;
          }
        }
      }

      // Check if floor underneath a settled pickup was blasted/dug out
      const supported = this.isBoxOverlappingSubCells(
        p.x - 7,
        p.y + 15,
        p.x + 7,
        p.y + 16,
        true
      );

      if (!supported || p.vy < 0) {
        p.settled = false;
        p.vy = Math.min(580, p.vy + 980 * dt);

        // Sub-stepped horizontal drift with leading-edge wall bounce
        if (Math.abs(p.vx) > 0.5) {
          const totalDx = p.vx * dt;
          const hSteps = Math.max(1, Math.ceil(Math.abs(totalDx) / 6));
          const stepDx = totalDx / hSteps;
          for (let st = 0; st < hSteps; st++) {
            const nextX = Math.max(
              TILE_SIZE + 10,
              Math.min(PLAYFIELD_WIDTH - TILE_SIZE - 10, p.x + stepDx)
            );
            const hitBorder =
              nextX <= TILE_SIZE + 10.5 || nextX >= PLAYFIELD_WIDTH - TILE_SIZE - 10.5;
            const leadLeft = stepDx > 0 ? p.x : nextX - 8;
            const leadRight = stepDx > 0 ? nextX + 8 : p.x;
            if (
              hitBorder ||
              this.isBoxOverlappingSubCells(leadLeft, p.y - 11, leadRight, p.y + 13, true)
            ) {
              p.vx = -p.vx * 0.35;
              break;
            }
            p.x = nextX;
          }
          p.vx *= Math.max(0, 1 - dt * 1.8);
        }

        // Sub-stepped vertical motion checking both upward ceilings & downward partial floors
        const totalDy = p.vy * dt;
        const vSteps = Math.max(1, Math.ceil(Math.abs(totalDy) / 6));
        const stepDy = totalDy / vSteps;
        let landed = false;
        for (let st = 0; st < vSteps; st++) {
          const nextY = Math.min(maxWorldY, p.y + stepDy);
          if (stepDy < 0) {
            if (this.isBoxOverlappingSubCells(p.x - 7, nextY - 12, p.x + 7, nextY - 2, true)) {
              const ceilSr = Math.floor((nextY - 12) / SUB_SIZE);
              p.y = (ceilSr + 1) * SUB_SIZE + 12.1;
              p.vy = 0;
              break;
            }
            p.y = nextY;
          } else {
            if (this.isBoxOverlappingSubCells(p.x - 7, nextY + 13, p.x + 7, nextY + 15, true)) {
              const landSr = Math.floor((nextY + 15) / SUB_SIZE);
              p.y = landSr * SUB_SIZE - 15;
              p.vy = 0;
              p.vx = 0;
              p.rot = 0;
              p.settled = true;
              landed = true;
              break;
            }
            p.y = nextY;
          }
        }

        if (landed) {
          // Snap back into the tile grid only if that cell is truly empty & unobstructed
          const landRow = Math.max(0, Math.min(this.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
          const landCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
          const targetTile = this.rows[landRow]?.[landCol];
          if (targetTile && targetTile.type === 'empty') {
            this.rows[landRow][landCol] = {
              type: p.type,
              hp: 0,
              maxHp: 0,
              variant: p.variant,
              playerDug: true,
              goldRushBonus: p.goldRushBonus,
              goldRushOriginalType: p.goldRushOriginalType,
            };
            this.spawnParticles(p.x, p.y + 10, '#a8a29e', 3);
            this.fallingPickups.splice(i, 1);
            continue;
          }
        } else {
          p.rot += p.vrot * dt;
        }
      } else {
        p.vy = 0;
        p.vx = 0;
        p.rot *= Math.max(0, 1 - dt * 12);
        p.settled = true;
      }

      // Allow Rick to catch falling or floor-stacked pickups immediately
      if (Math.abs(p.x - pxCenter) < 24 && Math.abs(p.y - pyCenter) < 26) {
        this.fallingPickups.splice(i, 1);
        const gridRow = Math.max(0, Math.min(this.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
        const gridCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
        const isGolden = Boolean(p.goldRushBonus) || this.goldRushTimer > 0;
        this.collectPickup(p.type, p.x, p.y, gridRow, gridCol, isGolden);
      }
    }
  }

  private isTileNearPlayerView(row: number, col: number): boolean {
    const worldX = col * TILE_SIZE + TILE_SIZE / 2;
    const worldY = row * TILE_SIZE + TILE_SIZE / 2;
    const margin = TILE_SIZE * 1.5;
    return (
      worldX >= this.cameraX + DEPTH_BAR_WIDTH - margin &&
      worldX <= this.cameraX + CANVAS_WIDTH + margin &&
      worldY >= this.cameraY - margin &&
      worldY <= this.cameraY + this.viewHeight + margin
    );
  }

  private queueBoreChainBlast(
    row: number,
    col: number,
    golden: boolean,
    chainDepth: number,
    dirRow: number,
    dirCol: number
  ): boolean {
    if (
      chainDepth > MAX_CHAIN_DEPTH ||
      this.pendingChainBlasts.length >= MAX_PENDING_CHAIN_BLASTS ||
      !this.isTileNearPlayerView(row, col)
    ) {
      return false;
    }
    this.pendingChainBlasts.push({
      row,
      col,
      kind: 'bore_bomb',
      timer: 0.11,
      golden,
      chainDepth,
      dirRow,
      dirCol,
    });
    return true;
  }

  private igniteChainedDynamite(
    row: number,
    col: number,
    fuseSeconds: number,
    chainDepth: number
  ): void {
    if (!this.isTileNearPlayerView(row, col)) return;
    const tile = this.rows[row]?.[col];
    if (!tile || tile.type !== 'dynamite') return;
    const alreadyLit = tile.fuseTimer !== undefined;
    tile.fuseTimer = alreadyLit ? Math.min(tile.fuseTimer!, fuseSeconds) : fuseSeconds;
    tile.chainDepth = Math.max(tile.chainDepth ?? 0, chainDepth);
    if (!alreadyLit) {
      const tx = col * TILE_SIZE + TILE_SIZE / 2;
      const ty = row * TILE_SIZE + TILE_SIZE / 2;
      this.spawnParticles(tx, ty - 6, '#f97316', 8);
      this.addFloatingText(tx, row * TILE_SIZE, 'FUSE LIT!', '#f97316');
    }
  }

  private detonateBoreBomb(
    centerRow: number,
    centerCol: number,
    golden: boolean,
    chainDepth = 0,
    dirRow = 1,
    dirCol = 0
  ): void {
    soundFx.playBoreBlast();
    this.shakeAmount = Math.max(this.shakeAmount, chainDepth > 0 ? 9 : 7.5);
    const blastAngle = Math.atan2(dirRow, dirCol);

    // Subtle safe opposite recoil on initial blast — never hurts Rick!
    if (chainDepth === 0) {
      if (dirRow > 0) {
        this.player.vy = Math.min(this.player.vy, -110);
      } else if (dirCol !== 0) {
        this.knockbackVx = -dirCol * 85;
      }
    }

    const bx = centerCol * TILE_SIZE + TILE_SIZE / 2;
    const by = centerRow * TILE_SIZE + TILE_SIZE / 2;

    this.boreBlasts.push({
      x: bx,
      y: by,
      angle: blastAngle,
      timer: 0,
      duration: 0.38,
      golden,
    });
    if (this.boreBlasts.length > MAX_BLAST_EFFECTS) {
      this.boreBlasts.splice(0, this.boreBlasts.length - MAX_BLAST_EFFECTS);
    }

    // Directional electric-cyan sparks shooting along the 3-wide cardinal bore corridor
    const baseSparks = chainDepth > 0 ? 12 : 20;
    const sparkCount = Math.min(baseSparks, Math.max(4, MAX_PARTICLES - this.particles.length));
    for (let i = 0; i < sparkCount; i++) {
      const spread = (Math.random() - 0.5) * 0.52;
      const angle = blastAngle + spread;
      const speed = 165 + Math.random() * 235;
      const life = 0.24 + Math.random() * 0.26;
      const roll = Math.random();
      this.particles.push({
        x: bx + Math.cos(blastAngle) * 8 + (Math.random() - 0.5) * 26,
        y: by + Math.sin(blastAngle) * 8 + (Math.random() - 0.5) * 26,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        color:
          roll < 0.5
            ? '#22d3ee'
            : roll < 0.82
            ? '#38bdf8'
            : golden
            ? '#fef08a'
            : '#e0f2fe',
        size: 3.5 + Math.random() * 4,
      });
    }

    const rushMult = this.goldRushTimer > 0 ? 2 : 1;
    let cleared = 0;
    let coffinsInBlast = 0;

    // 3-wide x 5-long cardinal breaching corridor (North / South / East / West)
    const blastPattern: Array<[number, number]> = [];
    const perpRow = -dirCol;
    const perpCol = dirRow;
    for (let step = 1; step <= 5; step++) {
      for (let side = -1; side <= 1; side++) {
        blastPattern.push([dirRow * step + perpRow * side, dirCol * step + perpCol * side]);
      }
    }

    let minBlastRow = centerRow;
    let maxBlastRow = centerRow;
    let minBlastCol = centerCol;
    let maxBlastCol = centerCol;

    for (const [dr, dc] of blastPattern) {
      const rr = centerRow + dr;
      const cc = centerCol + dc;
      if (rr < SURFACE_GROUND_ROW || cc < 0 || cc >= GRID_COLS) continue;
      minBlastRow = Math.min(minBlastRow, rr);
      maxBlastRow = Math.max(maxBlastRow, rr);
      minBlastCol = Math.min(minBlastCol, cc);
      maxBlastCol = Math.max(maxBlastCol, cc);

      const t = this.rows[rr]?.[cc];
      if (!t) continue;
      if (
        t.type === 'loot' ||
        t.type === 'sharp_edge' ||
        t.type === 'lantern_flare' ||
        t.type === 'moonshine' ||
        t.type === 'mushroom'
      ) {
        // Blown free in the blast — render unburied and drop intact to crater bottom
        t.playerDug = true;
        continue;
      }
      if (
        t.type === 'empty' ||
        t.type === 'escape_hatch' ||
        t.type === 'crypt_brick' ||
        t.type === 'pipe' ||
        t.type === 'steam_pipe'
      ) {
        continue;
      }

      if (t.type === 'bore_bomb') {
        const queued = this.queueBoreChainBlast(
          rr,
          cc,
          Boolean(t.goldRushBonus) || this.goldRushTimer > 0,
          chainDepth + 1,
          dirRow,
          dirCol
        );
        if (queued) {
          this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        }
        continue;
      }

      if (t.type === 'dynamite') {
        // Safely destroy/neutralize TNT inside the Bore Charge crater without hurting Rick
        this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        this.obstaclesCleared++;
        cleared++;
        this.spawnParticles(
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          '#38bdf8',
          7
        );
        continue;
      }

      if (t.type === 'coffin') {
        coffinsInBlast++;
        this.coffinsSmashed++;
      }
      this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
      this.obstaclesCleared++;
      cleared++;
      this.spawnParticles(
        cc * TILE_SIZE + TILE_SIZE / 2,
        rr * TILE_SIZE + TILE_SIZE / 2,
        this.colorForTile(t.type),
        5
      );
    }

    if (cleared > 0) {
      this.combo = Math.min(8, this.combo + 1);
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 1.85;
      this.score += cleared * 25 * this.combo * rushMult;
    }

    if (coffinsInBlast >= 2) {
      const graveBonus = 150 * rushMult;
      this.score += graveBonus;
      this.addFloatingText(bx, by - 32, `GRAVE ROBBER! +${graveBonus}`, '#fbbf24');
    }

    const dirArrow = arrowForDirection(dirRow, dirCol);
    let label = `BORE BLAST! ${dirArrow}`;
    if (chainDepth > 0) {
      const chainBonus = 120 * chainDepth * rushMult;
      this.score += chainBonus;
      label = `CHAIN REACTION! x${chainDepth + 1} +${chainBonus}`;
    }
    this.addFloatingText(bx, by - 12, label, golden ? '#67e8f9' : '#38bdf8');

    // Drop any pickups & loose gravel blown unsupported inside or directly above the blast column
    this.releaseUnsupportedPickupsInRegion(
      minBlastRow - 1,
      maxBlastRow,
      minBlastCol,
      maxBlastCol,
      true
    );
    this.triggerUnsupportedGravelInRegion(
      minBlastRow - 1,
      maxBlastRow,
      minBlastCol,
      maxBlastCol
    );
  }

  private detonateDynamite(centerRow: number, centerCol: number, chainDepth = 0): void {
    // Clear the detonating TNT tile first so it can never re-trigger itself
    if (this.rows[centerRow]?.[centerCol]?.type === 'dynamite') {
      this.rows[centerRow][centerCol] = {
        type: 'empty',
        hp: 0,
        maxHp: 0,
        variant: 0,
        playerDug: true,
      };
    }

    soundFx.playExplosion();
    this.shakeAmount = Math.max(this.shakeAmount, 13);
    if (this.mobAlerted && Math.random() < 0.55) {
      this.triggerMobBark('dynamite', 'angry', 2.6);
    }

    const ex = centerCol * TILE_SIZE + TILE_SIZE / 2;
    const ey = centerRow * TILE_SIZE + TILE_SIZE / 2;
    const distToPlayer = Math.hypot(
      this.player.x + PLAYER_WIDTH / 2 - ex,
      this.player.y + PLAYER_HEIGHT / 2 - ey
    );
    if (distToPlayer <= TILE_SIZE * 5) {
      this.flinchTimer = Math.max(this.flinchTimer, 0.45);
    }
    this.tntBlasts.push({ x: ex, y: ey, timer: 0, duration: 0.44 });
    if (this.tntBlasts.length > MAX_BLAST_EFFECTS) {
      this.tntBlasts.splice(0, this.tntBlasts.length - MAX_BLAST_EFFECTS);
    }

    // Distinct fiery crimson-red & blazing orange particles (danger palette)
    this.spawnParticles(ex, ey, '#ef4444', chainDepth > 0 ? 14 : 22);
    this.spawnParticles(ex, ey, '#f97316', chainDepth > 0 ? 10 : 16);
    this.spawnParticles(ex, ey, '#3f3f46', chainDepth > 0 ? 5 : 8);

    // Full 2-tile radial explosion & chain trigger radius
    const blastRadiusTiles = 2.25;
    const burnedTarCoords: Array<{ r: number; c: number }> = [];
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const rr = centerRow + dr;
        const cc = centerCol + dc;
        const t = this.rows[rr]?.[cc];
        if (!t) continue;
        if (t.type === 'escape_hatch' || t.type === 'crypt_brick') continue;

        const tileDist = Math.hypot(dr, dc);

        if (
          tileDist <= blastRadiusTiles &&
          (t.type === 'loot' ||
            t.type === 'sharp_edge' ||
            t.type === 'lantern_flare' ||
            t.type === 'moonshine')
        ) {
          t.playerDug = true;
          continue;
        }

        if (tileDist <= blastRadiusTiles && (t.type === 'mushroom' || t.type === 'bounce_cap')) {
          this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          this.spawnParticles(
            cc * TILE_SIZE + TILE_SIZE / 2,
            rr * TILE_SIZE + TILE_SIZE / 2,
            t.type === 'bounce_cap' ? '#3b82f6' : '#a855f7',
            t.type === 'bounce_cap' ? 10 : 6
          );
          continue;
        }

        if (tileDist <= blastRadiusTiles && t.type === 'bore_bomb') {
          const { dirRow, dirCol } = quantize4WayDirection(dc, dr);
          const queued = this.queueBoreChainBlast(
            rr,
            cc,
            Boolean(t.goldRushBonus) || this.goldRushTimer > 0,
            chainDepth + 1,
            dirRow,
            dirCol
          );
          if (queued) {
            this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          }
          continue;
        }

        if (
          tileDist <= blastRadiusTiles &&
          t.type === 'dynamite' &&
          (rr !== centerRow || cc !== centerCol)
        ) {
          // Light neighboring TNT on a rapid visible fuse instead of instant detonation
          if (chainDepth < MAX_CHAIN_DEPTH) {
            this.igniteChainedDynamite(rr, cc, 0.36, chainDepth + 1);
          }
          continue;
        }

        if (tileDist <= blastRadiusTiles && t.type === 'tar_oil') {
          this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          this.obstaclesCleared++;
          this.score += 30;
          burnedTarCoords.push({ r: rr, c: cc });
          this.spawnParticles(
            cc * TILE_SIZE + TILE_SIZE / 2,
            rr * TILE_SIZE + TILE_SIZE / 2,
            '#09090b',
            8
          );
          this.spawnParticles(
            cc * TILE_SIZE + TILE_SIZE / 2,
            rr * TILE_SIZE + TILE_SIZE / 2,
            '#f97316',
            8
          );
          continue;
        }

        if (isBrushCarvableTile(t.type)) {
          const carved = carveSubMaskCircle(t, rr, cc, ex, ey, TILE_SIZE * 2.25);
          if (carved > 0) {
            t.playerDug = true;
            if (t.subMask === 0) {
              this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
              this.obstaclesCleared++;
              this.score += 20;
            }
          }
        } else if (
          tileDist <= blastRadiusTiles &&
          (isDestructibleTile(t.type) || t.type === 'boulder' || t.type === 'shock_relic')
        ) {
          this.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          this.obstaclesCleared++;
          this.score += 20;
        }
      }
    }

    for (const tarPos of burnedTarCoords) {
      this.igniteSurfacesAroundTar(tarPos.r, tarPos.c);
    }

    if (chainDepth > 0) {
      const rushMult = this.goldRushTimer > 0 ? 2 : 1;
      const chainBonus = 100 * chainDepth * rushMult;
      this.score += chainBonus;
      this.addFloatingText(
        ex,
        ey - 14,
        `CHAIN REACTION! x${chainDepth + 1} +${chainBonus}`,
        '#fde047'
      );
    }

    for (const cr of this.critters) {
      if (
        cr.squishedTimer === undefined &&
        Math.hypot(cr.x - ex, cr.y - 6 - ey) <= TILE_SIZE * blastRadiusTiles
      ) {
        this.crushCritter(cr, 'BLASTED!', 40);
      }
    }

    // Drop any pickups & loose gravel blown unsupported inside or right above the TNT blast crater
    this.releaseUnsupportedPickupsInRegion(
      centerRow - 3,
      centerRow + 3,
      centerCol - 3,
      centerCol + 3,
      true
    );
    this.triggerUnsupportedGravelInRegion(
      centerRow - 4,
      centerRow + 3,
      centerCol - 3,
      centerCol + 3
    );
    this.collapseFloatingCoffinsInRegion(
      centerRow - 4,
      centerRow + 3,
      centerCol - 3,
      centerCol + 3
    );

    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;
    if (Math.hypot(px - ex, py - ey) < TILE_SIZE * 2.05) {
      if (this.isInvulnerable()) {
        const shieldColor = this.goldRushTimer > 0 ? '#fde047' : '#34d399';
        const pushDir = px >= ex ? 1 : -1;
        this.knockbackVx = pushDir * 240;
        this.player.vy = -270;
        this.player.grounded = false;
        this.spawnParticles(px, py, shieldColor, 14);
        this.addFloatingText(px, py - 24, 'NOT A SCRATCH!', shieldColor);
      } else {
        this.finishRun('dynamite', ex, ey);
      }
    }
  }

  private updatePressure(dt: number): void {
    const depth = this.getDepthMeters();

    // Mobsters watch casually from the surface until Rick descends past MOB_ALERT_DEPTH_METERS
    // (if Rick lingers/hops around at the top too long, they lose patience and open fire)
    if (!this.mobAlerted) {
      if (depth >= MOB_ALERT_DEPTH_METERS) {
        this.mobAlerted = true;
        this.suspicion = 0;
        this.surfaceLoiterTimer = 0;
        this.stallTimer = 0;
        this.stallRefY = this.player.y;
        this.collapseY = Math.min(this.player.y - TILE_SIZE * 2.5, (SURFACE_GROUND_ROW - 0.6) * TILE_SIZE);
        soundFx.playWarning();
        this.triggerMobBark('alert', 'alert', 2.6, true);
        this.addFloatingText(
          this.player.x + PLAYER_WIDTH / 2,
          this.player.y - 26,
          "HEY! HE'S BOLTING!",
          '#ef4444'
        );
      } else {
        const hopMultiplier = this.player.grounded ? 1 : 1.5;
        this.surfaceLoiterTimer += dt * hopMultiplier;
        if (this.surfaceLoiterTimer > SURFACE_LOITER_GRACE_SECONDS) {
          const span = Math.max(1, SURFACE_LOITER_LIMIT_SECONDS - SURFACE_LOITER_GRACE_SECONDS);
          const ratio = (this.surfaceLoiterTimer - SURFACE_LOITER_GRACE_SECONDS) / span;
          this.suspicion = Math.min(100, ratio * 100);
          if (this.suspicion > 50) {
            soundFx.playWarning();
          }
          if (this.suspicion >= 100) {
            const shooterX = PLAYFIELD_WIDTH / 2 + 122;
            const shooterY = SURFACE_GROUND_ROW * TILE_SIZE - 26;
            soundFx.playTommyBurst();
            this.finishRun('tommy_gun', shooterX, shooterY);
          }
        } else {
          this.suspicion = 0;
        }
        return;
      }
    }

    // 0. Stall-triggered downward camera creep (forces Rick to keep pushing deeper!)
    const stallPaused =
      this.nearEscapeHatch ||
      this.flareBlindTimer > 0 ||
      this.activeFlares.length > 0 ||
      this.goldRushTimer > 0;

    if (this.player.y >= this.stallRefY + TILE_SIZE * 0.65) {
      this.stallRefY = this.player.y;
      this.stallTimer = 0;
    }

    let stallRamp = 0;
    if (stallPaused) {
      this.stallTimer = 0;
      this.stallRefY = Math.max(this.stallRefY, this.player.y);
      this.cameraCreepOffset = Math.max(0, this.cameraCreepOffset - dt * 240);
    } else {
      this.stallTimer += dt;
      if (this.stallTimer > STALL_GRACE_SECONDS) {
        stallRamp = Math.min(1, (this.stallTimer - STALL_GRACE_SECONDS) / 2.8);
        const creepSpeed =
          STALL_CREEP_BASE_SPEED + stallRamp * (STALL_CREEP_MAX_SPEED - STALL_CREEP_BASE_SPEED);
        const maxCreep = CANVAS_HEIGHT * 0.42 - 18;
        this.cameraCreepOffset = Math.min(maxCreep, this.cameraCreepOffset + creepSpeed * dt);
        if (stallRamp > 0.25) {
          this.triggerMobBark('stalling', 'alert', 2.6);
        }
      } else {
        this.cameraCreepOffset = Math.max(0, this.cameraCreepOffset - dt * 210);
      }
    }

    // 1. Rappelling Hit Squad descent (smooth scaling through deep cycled zones + extra heat in Infernal Core)
    if (!this.nearEscapeHatch) {
      const zone = this.generator.getStratumForDepth(depth);
      const baseSpeed =
        Math.min(165, 39 + Math.min(300, depth) * 0.14 + Math.max(0, depth - 300) * 0.068) +
        (zone === 'infernal_core' ? 14 : 0);
      const stallBonus = stallRamp > 0 ? 20 + stallRamp * 46 : 0;
      this.collapseY += (baseSpeed + stallBonus) * dt;
      // Balanced rubberband so mobsters keep steady pressure without feeling unfair
      const minTrailY = this.cameraY - (175 - stallRamp * 95);
      if (this.collapseY < minTrailY) {
        this.collapseY += (minTrailY - this.collapseY) * Math.min(1, dt * (1.55 + stallRamp * 1.6));
      }
    }

    if (this.collapseY >= this.player.y + 8) {
      if (this.isInvulnerable()) {
        this.collapseY = this.player.y - 10;
        const px = this.player.x + PLAYER_WIDTH / 2;
        const pingColor = this.goldRushTimer > 0 ? '#fde047' : '#34d399';
        if (this.mobShotCooldown <= 0) {
          this.mobShotCooldown = 0.22 + Math.random() * 0.14;
          const shooterX = px + (Math.random() < 0.5 ? -36 : 36);
          const shooterY = this.collapseY - 12;
          const hitX = px + (Math.random() - 0.5) * 14;
          const hitY = this.player.y + 8 + Math.random() * 14;
          const deflectSide = Math.random() < 0.5 ? -1 : 1;
          this.ricochetBullets.push({
            startX: shooterX,
            startY: shooterY,
            hitX,
            hitY,
            endX: hitX + deflectSide * (85 + Math.random() * 85),
            endY: hitY - (20 + Math.random() * 65),
            timer: 0,
            duration: 0.24,
          });
          if (this.ricochetBullets.length > MAX_RICOCHET_BULLETS) {
            this.ricochetBullets.shift();
          }
          soundFx.playRicochet();
          this.spawnParticles(hitX, hitY, pingColor, 6);
        }
        if (this.goldDeflectCooldown <= 0) {
          this.goldDeflectCooldown = 0.55;
          this.addFloatingText(
            px,
            this.player.y - 16,
            Math.random() < 0.5 ? 'TING!' : 'BULLETPROOF!',
            pingColor
          );
        }
      } else {
        this.finishRun('cave_in', this.player.x + PLAYER_WIDTH / 2, this.collapseY - 14);
        return;
      }
    }

    // 2. Gangster Spotlight tracks the top opening with a fair reaction window
    const rawOriginWorldY = Math.max(
      SURFACE_GROUND_ROW * TILE_SIZE,
      Math.max(this.cameraY, this.collapseY + 2)
    );
    const span = findTopDugOpeningSpan(
      this.rows,
      rawOriginWorldY,
      this.player.x + PLAYER_WIDTH / 2
    );
    this.spotlightX += (span.centerX - this.spotlightX) * Math.min(1, dt * 7.8);

    if (this.flareBlindTimer > 0 || this.activeFlares.length > 0 || this.nearEscapeHatch) {
      this.suspicion = Math.max(0, this.suspicion - 35 * dt);
      return;
    }

    const maxWobble = Math.max(0, Math.min(11, span.halfWidth - 7));
    const beamCenterX = this.spotlightX + Math.sin(this.time * 3.5) * maxWobble;
    const playerCenterX = this.player.x + PLAYER_WIDTH / 2;
    const playerHeadY = this.player.y + 8;
    const topHalf = Math.min(18, Math.max(6, span.halfWidth - 2));
    const rayTopX =
      beamCenterX + Math.max(-topHalf, Math.min(topHalf, (playerCenterX - beamCenterX) * 0.28));
    const rayHitY = castSpotlightRayY(this.rows, rayTopX, playerCenterX, span.openingY, 365);
    const inSpotlightCone =
      Math.abs(playerCenterX - beamCenterX) < 66 &&
      playerHeadY >= span.openingY - 8 &&
      playerHeadY <= rayHitY + 10;

    if (inSpotlightCone) {
      if (this.isInvulnerable()) {
        // While invulnerable (Gold Rush or Moonshine), suspicion cools down while bullets ricochet off Rick!
        this.suspicion = Math.max(0, this.suspicion - 45 * dt);
        const pingColor = this.goldRushTimer > 0 ? '#fde047' : '#34d399';
        if (this.mobShotCooldown <= 0) {
          this.mobShotCooldown = 0.22 + Math.random() * 0.14;
          const hitX = playerCenterX + (Math.random() - 0.5) * 14;
          const hitY = this.player.y + 8 + Math.random() * 18;
          const deflectSide = Math.random() < 0.5 ? -1 : 1;
          const endX = hitX + deflectSide * (90 + Math.random() * 90);
          const endY = hitY - (25 + Math.random() * 75);
          if (this.ricochetBullets.length < MAX_RICOCHET_BULLETS) {
            this.ricochetBullets.push({
              startX: rayTopX,
              startY: span.openingY,
              hitX,
              hitY,
              endX,
              endY,
              timer: 0,
              duration: 0.24,
            });
          }
          soundFx.playRicochet();
          this.spawnParticles(hitX, hitY, pingColor, 6);
          if (this.goldDeflectCooldown <= 0) {
            this.goldDeflectCooldown = 0.65;
            this.addFloatingText(
              playerCenterX,
              this.player.y - 18,
              Math.random() < 0.5 ? 'TING!' : 'BULLETPROOF!',
              pingColor
            );
          }
          this.triggerMobBark('immortal', 'angry', 2.8);
        }
      } else {
        this.suspicion = Math.min(100, this.suspicion + 32 * dt);
        if (this.suspicion > 55) {
          soundFx.playWarning();
        }
        if (this.suspicion > 68) {
          this.triggerMobBark('alert', 'alert', 2.4);
        }
      }
    } else {
      this.suspicion = Math.max(0, this.suspicion - 30 * dt);
      if (this.mobBarkCooldown <= 0 && !this.mobBark && Math.random() < dt * 0.28) {
        this.triggerMobBark('ambient', 'angry', 2.7);
      }
    }

    if (this.suspicion >= 100 && !this.isInvulnerable()) {
      this.finishRun('spotlight');
    }
  }

  private triggerMobBark(
    category: keyof typeof MOB_BARKS,
    tone: MobBarkTone,
    duration = 2.8,
    force = false
  ): void {
    if (!force && (this.mobBark !== null || this.mobBarkCooldown > 0)) return;
    const pool = MOB_BARKS[category];
    const text = pool[Math.floor(Math.random() * pool.length)];
    this.mobBark = { text, timer: duration, maxTimer: duration, tone };
    this.mobBarkCooldown = 5.5;
  }

  private critterSpecForStratum(stratum: StratumId): {
    kind: CritterKind;
    speed: number;
    squishColor: string;
  } {
    switch (stratum) {
      case 'topsoil':
        return { kind: 'mole', speed: 34, squishColor: '#78350f' };
      case 'clay_mains':
        return { kind: 'sewer_rat', speed: 56, squishColor: '#64748b' };
      case 'crypts':
        return { kind: 'scarab', speed: 48, squishColor: '#0f766e' };
      case 'bedrock':
        return { kind: 'rock_crab', speed: 42, squishColor: '#9333ea' };
      case 'ancient_ruins':
        return { kind: 'clockwork_bug', speed: 52, squishColor: '#d97706' };
      case 'hollow_earth':
        return { kind: 'glow_grub', speed: 30, squishColor: '#14b8a6' };
      case 'infernal_core':
        return { kind: 'magma_imp', speed: 62, squishColor: '#dc2626' };
    }
  }

  private populateCrittersForRows(startRow: number, endRow: number): void {
    const MAX_CRITTERS = 85;
    const minRow = Math.max(SURFACE_GROUND_ROW + 2, startRow);
    const maxRow = Math.min(this.rows.length - 2, endRow);

    for (let r = minRow; r <= maxRow; r++) {
      if (this.critters.length >= MAX_CRITTERS) return;
      const row = this.rows[r];
      const belowRow = this.rows[r + 1];
      if (!row || !belowRow) continue;

      const depthMeters = Math.max(0, r - (SURFACE_GROUND_ROW - 1));
      // Keep checkpoint escape hatches quiet
      if (
        depthMeters >= CHECKPOINT_INTERVAL_ROWS &&
        depthMeters % CHECKPOINT_INTERVAL_ROWS <= 2
      ) {
        continue;
      }

      const stratum = this.generator.getStratumForDepth(depthMeters);
      const spec = this.critterSpecForStratum(stratum);

      // Detect wide open cavern floor runs vs smaller pockets for natural pacing
      let c = 1;
      while (c < GRID_COLS - 1) {
        if (this.critters.length >= MAX_CRITTERS) return;
        const canOccupyFloor = (cell: Tile): boolean =>
          cell.type === 'empty' && (!cell.decor || cell.decor === 'ribcage_vault_base');
        const isFloorSpot =
          canOccupyFloor(row[c]) &&
          isSolidTile(belowRow[c].type) &&
          belowRow[c].type !== 'dynamite';
        if (!isFloorSpot) {
          c++;
          continue;
        }
        const spanStart = c;
        while (
          c < GRID_COLS - 1 &&
          canOccupyFloor(row[c]) &&
          isSolidTile(belowRow[c].type) &&
          belowRow[c].type !== 'dynamite'
        ) {
          c++;
        }
        const spanLen = c - spanStart;
        const spawnChance =
          stratum === 'hollow_earth' && spanLen >= 4 ? 0.36 : spanLen >= 4 ? 0.3 : 0.24;

        for (let sc = spanStart; sc < c; sc++) {
          if (this.critters.length >= MAX_CRITTERS) return;
          if (Math.random() < spawnChance) {
            const rawX = sc * TILE_SIZE + TILE_SIZE * (0.3 + Math.random() * 0.4);
            const spawnX = Math.max(
              spanStart * TILE_SIZE + 13,
              Math.min(c * TILE_SIZE - 13, rawX)
            );
            const spawnY = (r + 1) * TILE_SIZE;
            if (
              this.isBoxOverlappingSubCells(
                spawnX - 11,
                spawnY - 14,
                spawnX + 11,
                spawnY - 2,
                true
              ) ||
              !this.isBoxOverlappingSubCells(
                spawnX - 6,
                spawnY + 0.2,
                spawnX + 6,
                spawnY + 2,
                true
              )
            ) {
              continue;
            }
            this.critters.push({
              x: spawnX,
              y: spawnY,
              vx: 0,
              vy: 0,
              dir: Math.random() < 0.5 ? -1 : 1,
              kind: spec.kind,
              speed: spec.speed * (0.85 + Math.random() * 0.3),
              phase: Math.random() * Math.PI * 2,
              squishColor: spec.squishColor,
            });
            sc += 2; // Space out wildlife across wide caverns cleanly
          }
        }
      }
    }
  }

  private maybeUnearthCritter(row: number, col: number): void {
    if (this.critters.length >= 85) return;
    if (row < SURFACE_GROUND_ROW + 2) return;
    if (Math.random() >= 0.095) return;

    const spawnX = col * TILE_SIZE + TILE_SIZE / 2;
    let spawnY = (row + 1) * TILE_SIZE - 4;
    if (this.isBoxOverlappingSubCells(spawnX - 11, spawnY - 14, spawnX + 11, spawnY - 2, true)) {
      const midY = row * TILE_SIZE + TILE_SIZE * 0.65;
      if (this.isBoxOverlappingSubCells(spawnX - 11, midY - 14, spawnX + 11, midY - 2, true)) {
        return;
      }
      spawnY = midY;
    }

    const depthMeters = Math.max(0, row - (SURFACE_GROUND_ROW - 1));
    const stratum = this.generator.getStratumForDepth(depthMeters);
    const spec = this.critterSpecForStratum(stratum);
    this.critters.push({
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: -135,
      dir: Math.random() < 0.5 ? -1 : 1,
      kind: spec.kind,
      speed: spec.speed * (0.9 + Math.random() * 0.25),
      phase: Math.random() * Math.PI * 2,
      squishColor: spec.squishColor,
    });
  }

  private crushCritter(cr: Critter, verb: string, basePoints = 40): void {
    if (cr.squishedTimer !== undefined) return;
    cr.squishedTimer = 0.65;
    cr.vy = 0;

    soundFx.playCritterStomp();
    this.shakeAmount = Math.max(this.shakeAmount, 2.4);

    const rushMult = this.goldRushTimer > 0 ? 2 : 1;
    const gain = basePoints * this.combo * rushMult;
    this.score += gain;
    this.combo = Math.min(8, this.combo + 1);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1.65;
    this.addGoldRushCharge(1.5);

    this.spawnParticles(cr.x, cr.y - 6, cr.squishColor, 11);
    this.spawnParticles(cr.x, cr.y - 6, '#e2e8f0', 4);
    this.addFloatingText(cr.x, cr.y - 20, `${verb} +${gain}`, cr.squishColor);
  }

  private updateCritters(dt: number, playerDropStomping = false): void {
    const CRITTER_HALF_W = 11;
    const pLeft = this.player.x;
    const pRight = this.player.x + PLAYER_WIDTH;
    const pTop = this.player.y;
    const pBottom = this.player.y + PLAYER_HEIGHT;
    const canStomp =
      playerDropStomping ||
      this.player.vy > 20 ||
      !this.player.grounded ||
      this.goldRushTimer > 0 ||
      this.isEnlightenedActive();

    for (let i = this.critters.length - 1; i >= 0; i--) {
      const cr = this.critters[i];

      if (
        cr.y < this.cameraY - 260 ||
        (this.mobAlerted && cr.y < this.collapseY - 120)
      ) {
        this.critters.splice(i, 1);
        continue;
      }

      if (cr.squishedTimer !== undefined) {
        cr.squishedTimer -= dt;
        if (cr.squishedTimer <= 0) {
          this.critters.splice(i, 1);
        }
        continue;
      }

      if (cr.y > this.cameraY + this.viewHeight + 280) {
        continue;
      }

      // Sub-stepped gravity checking strictly ceiling above & floor below feet (never adjacent side walls)
      cr.vy = Math.min(460, cr.vy + GRAVITY * 0.72 * dt);
      const totalDy = cr.vy * dt;
      const vSteps = Math.max(1, Math.ceil(Math.abs(totalDy) / 6));
      const stepDy = totalDy / vSteps;
      let supported = false;
      for (let st = 0; st < vSteps; st++) {
        const nextY = cr.y + stepDy;
        if (stepDy < 0) {
          if (this.isBoxOverlappingSubCells(cr.x - 8, nextY - 14, cr.x + 8, nextY - 2, true)) {
            const ceilSr = Math.floor((nextY - 14) / SUB_SIZE);
            cr.y = (ceilSr + 1) * SUB_SIZE + 14.1;
            cr.vy = 0;
            break;
          }
          cr.y = nextY;
        } else {
          if (this.isBoxOverlappingSubCells(cr.x - 7, nextY + 0.1, cr.x + 7, nextY + 1.5, true)) {
            const footSr = Math.floor((nextY + 1.5) / SUB_SIZE);
            cr.y = footSr * SUB_SIZE;
            cr.vy = 0;
            supported = true;
            break;
          }
          cr.y = nextY;
        }
      }
      if (!supported && cr.vy >= 0) {
        supported = this.isBoxOverlappingSubCells(cr.x - 7, cr.y + 0.1, cr.x + 7, cr.y + 1.6, true);
      }

      // Gently depenetrate if a side wall/edge was brushing one shoulder before moving
      const leftPinch = this.isBoxOverlappingSubCells(
        cr.x - CRITTER_HALF_W,
        cr.y - 14,
        cr.x - 2,
        cr.y - 2,
        true
      );
      const rightPinch = this.isBoxOverlappingSubCells(
        cr.x + 2,
        cr.y - 14,
        cr.x + CRITTER_HALF_W,
        cr.y - 2,
        true
      );
      if (leftPinch && !rightPinch) {
        cr.x = Math.min(PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W, cr.x + 2);
      } else if (rightPinch && !leftPinch) {
        cr.x = Math.max(TILE_SIZE + CRITTER_HALF_W, cr.x - 2);
      }

      // Sub-stepped horizontal scuttling using leading-edge box against solid & buried blocks
      const totalDx = cr.dir * cr.speed * dt;
      const hSteps = Math.max(1, Math.ceil(Math.abs(totalDx) / 5));
      const stepDx = totalDx / hSteps;
      for (let st = 0; st < hSteps; st++) {
        const nextX = Math.max(
          TILE_SIZE + CRITTER_HALF_W,
          Math.min(PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W, cr.x + stepDx)
        );
        const hitBound =
          nextX <= TILE_SIZE + CRITTER_HALF_W + 0.5 ||
          nextX >= PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W - 0.5;
        const leadLeft = cr.dir > 0 ? cr.x : nextX - CRITTER_HALF_W;
        const leadRight = cr.dir > 0 ? nextX + CRITTER_HALF_W : cr.x;
        const wallAhead = this.isBoxOverlappingSubCells(
          leadLeft,
          cr.y - 14,
          leadRight,
          cr.y - 2,
          true
        );
        const ledgeAhead =
          !supported ||
          this.isBoxOverlappingSubCells(
            nextX + cr.dir * 9 - 2,
            cr.y + 0.5,
            nextX + cr.dir * 9 + 2,
            cr.y + 4,
            true
          );

        if (hitBound || wallAhead || !ledgeAhead) {
          cr.dir = cr.dir === 1 ? -1 : 1;
          break;
        }
        cr.x = nextX;
      }
      cr.phase += dt * (cr.speed * 0.16);

      // Rick drop-stomping onto a critter crushes/crumps it to bits!
      if (
        canStomp &&
        cr.vy >= -25 &&
        pRight > cr.x - 13 &&
        pLeft < cr.x + 13 &&
        pBottom >= cr.y - 18 &&
        pTop <= cr.y + 4
      ) {
        this.crushCritter(cr, cr.kind === 'glow_grub' ? 'SQUISH!' : 'CRUMPED!', 40);
        if (this.controls.up && this.player.vy > 0) {
          this.player.vy = -310;
          this.player.grounded = false;
        }
      }
    }
  }

  private updateEffects(dt: number): void {
    if (this.mobBarkCooldown > 0) {
      this.mobBarkCooldown = Math.max(0, this.mobBarkCooldown - dt);
    }
    if (this.mobBark) {
      this.mobBark.timer -= dt;
      if (this.mobBark.timer <= 0) {
        this.mobBark = null;
      }
    }

    // Update flying flare projectiles homing toward the light source
    for (let i = this.activeFlares.length - 1; i >= 0; i--) {
      const flare = this.activeFlares[i];
      flare.timer += dt;
      const p = Math.min(1, flare.timer / flare.duration);
      const eased = 1 - Math.pow(1 - p, 2);

      const targetX = this.mobAlerted ? this.spotlightX : PLAYFIELD_WIDTH / 2 - 140;
      const targetY = this.mobAlerted
        ? Math.max(SURFACE_GROUND_ROW * TILE_SIZE, Math.max(this.cameraY + 12, this.collapseY + 4))
        : SURFACE_GROUND_ROW * TILE_SIZE - 34;

      flare.x =
        flare.startX +
        (targetX - flare.startX) * eased +
        Math.sin(p * Math.PI) * flare.arcOffset;
      flare.y = flare.startY + (targetY - flare.startY) * eased;

      // Hot fiery spark trail
      if (this.particles.length < MAX_PARTICLES) {
        this.particles.push({
          x: flare.x + (Math.random() - 0.5) * 6,
          y: flare.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 45,
          vy: 30 + Math.random() * 50,
          life: 0.25,
          maxLife: 0.25,
          color: Math.random() < 0.5 ? '#fde047' : '#f97316',
          size: 3.5,
        });
      }

      if (p >= 1) {
        this.activeFlares.splice(i, 1);
        this.detonateFlareAtLight(targetX, targetY);
      }
    }

    for (let i = this.flareBursts.length - 1; i >= 0; i--) {
      const burst = this.flareBursts[i];
      burst.timer += dt;
      if (burst.timer >= burst.duration) {
        this.flareBursts.splice(i, 1);
      }
    }

    for (let i = this.discardedTools.length - 1; i >= 0; i--) {
      const tool = this.discardedTools[i];
      tool.vy = Math.min(540, tool.vy + 880 * dt);
      tool.x += tool.vx * dt;
      tool.y += tool.vy * dt;
      tool.rot += tool.vrot * dt;
      tool.life -= dt;
      if (tool.life <= 0) {
        this.discardedTools.splice(i, 1);
      }
    }

    for (let i = this.ricochetBullets.length - 1; i >= 0; i--) {
      const b = this.ricochetBullets[i];
      b.timer += dt;
      if (b.timer >= b.duration) {
        this.ricochetBullets.splice(i, 1);
      }
    }

    for (let i = this.boreBlasts.length - 1; i >= 0; i--) {
      const blast = this.boreBlasts[i];
      blast.timer += dt;
      if (blast.timer >= blast.duration) {
        this.boreBlasts.splice(i, 1);
      }
    }

    for (let i = this.tntBlasts.length - 1; i >= 0; i--) {
      const blast = this.tntBlasts[i];
      blast.timer += dt;
      if (blast.timer >= blast.duration) {
        this.tntBlasts.splice(i, 1);
      }
    }

    for (let i = this.shockArcs.length - 1; i >= 0; i--) {
      const arc = this.shockArcs[i];
      arc.timer += dt;
      if (arc.timer >= arc.duration) {
        this.shockArcs.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        // Swap-pop avoids shifting array elements on heavy chain bursts
        const last = this.particles.length - 1;
        if (i !== last) this.particles[i] = this.particles[last];
        this.particles.pop();
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) {
        const last = this.floatingTexts.length - 1;
        if (i !== last) this.floatingTexts[i] = this.floatingTexts[last];
        this.floatingTexts.pop();
      }
    }
  }

  private launchFlare(originX: number, originY: number, announcement = 'FLARE AWAY!'): void {
    this.suspicion = 0;
    soundFx.playPickup('flare');
    this.addFloatingText(originX, originY - 12, announcement, '#fb923c');
    this.activeFlares.push({
      startX: originX,
      startY: originY,
      x: originX,
      y: originY,
      timer: 0,
      duration: 0.38,
      arcOffset: (Math.random() < 0.5 ? -1 : 1) * 26,
    });
  }

  private detonateFlareAtLight(x: number, y: number): void {
    this.flareBlindTimer = FLARE_BLIND_DURATION;
    this.suspicion = 0;
    this.collapseY = Math.min(this.collapseY, this.cameraY - 170);
    this.shakeAmount = Math.max(this.shakeAmount, 5.5);
    soundFx.playFlareBurst();

    this.flareBursts.push({ x, y, timer: 0, duration: 0.5 });
    this.spawnParticles(x, y, '#fef08a', 18);
    this.spawnParticles(x, y, '#fb923c', 16);

    if (this.mobAlerted) {
      this.triggerMobBark('blinded', 'blinded', 3.4, true);
    }
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    const room = MAX_PARTICLES - this.particles.length;
    if (room <= 0) return;
    const scaled = this.particles.length > 140 ? Math.max(2, Math.ceil(count * 0.5)) : count;
    const n = Math.min(scaled, room);
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 170;
      const life = 0.25 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life,
        maxLife: life,
        color,
        size: 3 + Math.random() * 4,
      });
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
    });
  }

  private tryConsumeMoonshineGrace(
    cause: CauseOfEnd,
    impactX?: number,
    _impactY?: number
  ): boolean {
    if (cause === 'escaped' || !this.moonshineGrace || this.moonshineTimer <= 0) {
      return false;
    }

    this.moonshineGrace = false;
    this.graceInvulnTimer = 1.25;
    this.flinchTimer = Math.max(this.flinchTimer, 0.65);
    this.shakeAmount = Math.max(this.shakeAmount, 7.5);
    soundFx.playDig('clang');
    soundFx.playRicochet();

    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;
    this.spawnParticles(px, py, '#34d399', 16);
    this.addFloatingText(px, py - 24, 'LIQUID COURAGE! GRACE SAVED!', '#6ee7b7');

    if (cause === 'dynamite') {
      const pushDir = px >= (impactX ?? px) ? 1 : -1;
      this.knockbackVx = pushDir * 240;
      this.player.vy = -270;
      this.player.grounded = false;
    } else if (cause === 'steam_pipe' || cause === 'tar_fire') {
      this.player.vy = cause === 'tar_fire' ? -245 : -210;
      this.player.grounded = false;
    } else if (cause === 'spotlight') {
      this.suspicion = 0;
    } else if (cause === 'tommy_gun') {
      this.surfaceLoiterTimer = Math.max(0, SURFACE_LOITER_LIMIT_SECONDS - 3.5);
      this.suspicion = 35;
    } else if (cause === 'cave_in') {
      this.collapseY = this.player.y - TILE_SIZE * 2.2;
      this.player.vy = 140;
    }

    this.emitHud();
    return true;
  }

  private finishRun(cause: CauseOfEnd, impactX?: number, impactY?: number): void {
    if (this.phase === 'gameover' || this.phase === 'dying') return;
    if (cause !== 'escaped' && this.isInvulnerable()) return;
    if (this.tryConsumeMoonshineGrace(cause, impactX, impactY)) return;
    this.phase = 'dying';

    const escaped = cause === 'escaped';
    if (escaped) {
      this.score += 500 + this.checkpointsReached * 200;
    }

    const depthMeters = this.getDepthMeters();
    const playedAt = new Date().toISOString();
    const run: RunStats = {
      id: this.currentRunId || `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      depthMeters,
      durationSeconds: Number(this.durationSeconds.toFixed(1)),
      obstaclesCleared: this.obstaclesCleared,
      coffinsSmashed: this.coffinsSmashed,
      score: Math.round(this.score),
      maxCombo: this.maxCombo,
      escaped,
      checkpointsReached: this.checkpointsReached,
      longestEnlightenedSeconds: Number(this.longestEnlightenedSeconds.toFixed(1)),
      longestGoldRushSeconds: Number(this.longestGoldRushSeconds.toFixed(1)),
      soberSeconds: Number(this.soberSeconds.toFixed(1)),
      endStratum: this.generator.getStratumForDepth(depthMeters),
      causeOfEnd: cause,
      endQuip: pickCauseQuip(cause),
      playedAt,
      dateTag: toLocalDateTag(playedAt),
      ...(this.currentRunToken ? { runToken: this.currentRunToken } : {}),
    };

    this.pendingRun = run;
    saveGuestRun(run);
    soundFx.playGameOver(escaped);

    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;

    this.deathSequence = {
      cause,
      timer: 0,
      duration: escaped ? 0.75 : 1.15,
      originX: this.player.x,
      originY: this.player.y,
      hatOffsetY: -17,
      hatVy: -310,
      hatVx: -this.player.facing * 95,
      hatRot: 0,
      impactX,
      impactY,
    };

    if (cause === 'dynamite') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.player.vx = dir * 185;
      this.player.vy = -360;
      this.shakeAmount = 14;
      this.spawnParticles(px, py, '#f97316', 24);
      this.spawnParticles(px, py, '#3f3f46', 18);
      this.addFloatingText(px, py - 24, 'KABOOM!', '#fde047');
    } else if (cause === 'falling_rubble') {
      this.player.vx = 0;
      this.player.vy = 0;
      this.shakeAmount = 12;
      soundFx.playExplosion();
      this.spawnParticles(px, py, '#78716c', 22);
      this.spawnParticles(px, py, '#57534e', 14);
      this.addFloatingText(px, py - 24, 'SQUASHED!', '#f87171');
    } else if (cause === 'cave_in') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.player.vx = dir * 55;
      this.player.vy = -155;
      this.shakeAmount = 11;
      soundFx.playTommyBurst();
      this.spawnParticles(px, py, '#fde047', 14);
      this.spawnParticles(px, py, '#fb7185', 10);
      this.addFloatingText(px, py - 28, 'CORNERED!!', '#fb7185');
    } else if (cause === 'steam_pipe') {
      this.player.vx = 0;
      this.player.vy = 0;
      this.shakeAmount = 7;
      soundFx.playSteamVent(true);
      this.spawnParticles(px, py, '#f1f5f9', 24);
      this.addFloatingText(px, py - 24, 'SCALDED!', '#fb7185');
    } else if (cause === 'tar_fire') {
      this.player.vx = 0;
      this.player.vy = -120;
      this.shakeAmount = 9;
      soundFx.playExplosion();
      this.spawnParticles(px, py, '#ef4444', 20);
      this.spawnParticles(px, py, '#fbbf24', 16);
      this.addFloatingText(px, py - 24, 'TOASTED!', '#fb923c');
    } else if (cause === 'spotlight') {
      this.player.vx = 0;
      this.player.vy = 0;
      this.shakeAmount = 8;
      soundFx.playWarning();
      this.addFloatingText(px, py - 28, 'FREEZE!', '#ef4444');
    } else if (cause === 'tommy_gun') {
      this.player.vx = -65;
      this.player.vy = -170;
      this.shakeAmount = 10;
      this.spawnParticles(px, py, '#fde047', 12);
      this.addFloatingText(px, py - 28, 'RAT-A-TAT!!', '#fb7185');
    } else if (cause === 'escaped') {
      this.spawnParticles(px, py, '#34d399', 22);
      this.addFloatingText(px, py - 24, 'SEE YA!', '#34d399');
    }

    this.emitHud();
  }

  private updateDeathSequence(dt: number): void {
    const death = this.deathSequence;
    if (!death) {
      this.completeDeathToGameOver();
      return;
    }

    death.timer += dt;
    if (this.shakeAmount > 0) this.shakeAmount = Math.max(0, this.shakeAmount - dt * 22);

    const px = this.player.x + PLAYER_WIDTH / 2;
    const py = this.player.y + PLAYER_HEIGHT / 2;

    if (death.cause === 'dynamite') {
      this.player.vy = Math.min(MAX_FALL_SPEED, this.player.vy + GRAVITY * 0.85 * dt);
      this.player.x = Math.max(
        0,
        Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, this.player.x + this.player.vx * dt)
      );
      this.player.y += this.player.vy * dt;

      death.hatVy += 760 * dt;
      death.hatOffsetY += death.hatVy * dt;
      death.hatRot += 11 * dt;

      if (Math.random() < 0.55) {
        this.spawnParticles(px, py, '#52525b', 2);
      }
    } else if (death.cause === 'steam_pipe') {
      if (Math.random() < 0.45) {
        this.spawnParticles(px, py - 8, '#e2e8f0', 2);
      }
    } else if (death.cause === 'tar_fire') {
      if (Math.random() < 0.6) {
        this.spawnParticles(px, py - 6, Math.random() < 0.5 ? '#f97316' : '#fbbf24', 2);
      }
    } else if (death.cause === 'spotlight') {
      this.spotlightX += (px - this.spotlightX) * Math.min(1, dt * 14);
    } else if (death.cause === 'tommy_gun' || death.cause === 'cave_in') {
      this.player.vy = Math.min(MAX_FALL_SPEED, this.player.vy + GRAVITY * 0.75 * dt);
      this.player.x = Math.max(
        0,
        Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, this.player.x + this.player.vx * dt)
      );
      this.player.y += this.player.vy * dt;
      this.resolveVerticalCollisions();
      death.hatVy += 720 * dt;
      death.hatOffsetY += death.hatVy * dt;
      death.hatRot += 9 * dt;
    }

    if (death.timer >= death.duration) {
      this.completeDeathToGameOver();
    }
  }

  private completeDeathToGameOver(): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.needsPausedRender = true;
    if (this.pendingRun) {
      this.lastRun = this.pendingRun;
      this.onRunComplete(this.pendingRun);
    }
    this.emitHud();
  }

  private addGoldRushCharge(amount: number): void {
    if (this.goldRushTimer > 0 || amount <= 0) return;
    const prevCharge = this.goldRushCharge;
    this.goldRushCharge = Math.min(100, this.goldRushCharge + amount);
    if (this.goldRushCharge >= 100) {
      if (!this.isEnlightenedActive() || this.hangoverTimer > 0) {
        if (prevCharge < 100) {
          this.addFloatingText(
            this.player.x + PLAYER_WIDTH / 2,
            this.player.y - 18,
            'GOLD RUSH FULL! GET ENLIGHTENED TO TRIGGER!',
            '#fcd34d'
          );
          this.emitHud();
        }
        return;
      }
      this.activateGoldRush();
    }
  }

  private activateGoldRush(): void {
    if (this.goldRushTimer > 0 || !this.isEnlightenedActive() || this.hangoverTimer > 0) return;
    this.goldRushTimer = GOLD_RUSH_DURATION;
    this.sharpEdgeTimer = Math.max(this.sharpEdgeTimer, GOLD_RUSH_DURATION);
    const refreshed = Math.max(this.moonshineTimer, this.nauseaTimer, ENLIGHTENED_DURATION);
    this.moonshineTimer = refreshed;
    this.nauseaTimer = refreshed;
    this.enlightenedActive = true;
    this.spawnParticles(
      this.player.x + PLAYER_WIDTH / 2,
      this.player.y + PLAYER_HEIGHT / 2,
      '#e879f9',
      10
    );
    this.shakeAmount = Math.max(this.shakeAmount, 4.5);
    soundFx.playGoldRush();
    this.addFloatingText(
      this.player.x + PLAYER_WIDTH / 2,
      this.player.y - 34,
      'GOLD RUSH! ENLIGHTENED REFRESHED!',
      '#facc15'
    );
    this.boostRowsForGoldRush();
    this.emitHud();
  }

  private boostRowsForGoldRush(): void {
    const startRow = Math.max(SURFACE_GROUND_ROW + 2, Math.floor(this.player.y / TILE_SIZE) + 2);
    const endRow = Math.min(this.rows.length - 1, startRow + 40);
    const playerCol = Math.max(
      1,
      Math.min(GRID_COLS - 2, Math.floor((this.player.x + PLAYER_WIDTH / 2) / TILE_SIZE))
    );
    const minBoostCol = Math.max(1, playerCol - 6);
    const maxBoostCol = Math.min(GRID_COLS - 2, playerCol + 6);

    for (let r = startRow; r <= endRow; r++) {
      const row = this.rows[r];
      if (!row) continue;

      // Skip checkpoint chambers (escape hatches or interior crypt_brick floors),
      // while allowing regular Crypts rows that only have crypt_brick on outer walls (col 0 / GRID_COLS - 1)
      let skipRow = false;
      for (let c = 0; c < GRID_COLS; c++) {
        const t = row[c].type;
        if (t === 'escape_hatch' || (t === 'crypt_brick' && c > 0 && c < GRID_COLS - 1)) {
          skipRow = true;
          break;
        }
      }
      if (skipRow) continue;

      const rel = r - startRow;
      const earthCols: number[] = [];
      const outerEarthCols: number[] = [];
      for (let c = 1; c < GRID_COLS - 1; c++) {
        const type = row[c].type;
        if (isEarthTileType(type)) {
          if (c >= minBoostCol && c <= maxBoostCol) {
            earthCols.push(c);
          } else {
            outerEarthCols.push(c);
          }
        }
      }

      const pickFrom = (pool: number[]): number | null => {
        if (pool.length === 0) return null;
        const idx = Math.floor(Math.random() * pool.length);
        return pool.splice(idx, 1)[0];
      };

      const windowHasType = (type: Tile['type']): boolean => {
        for (let c = minBoostCol; c <= maxBoostCol; c++) {
          if (row[c].type === type) return true;
        }
        return false;
      };

      const injectBonus = (col: number | null, type: PickupTileType): void => {
        if (col === null) return;
        const orig = row[col].type as EarthTileType;
        row[col] = {
          type,
          hp: 0,
          maxHp: 0,
          variant: Math.floor(Math.random() * 4),
          goldRushBonus: true,
          goldRushOriginalType: orig,
        };
      };

      // Make Bore Detonators abundant during Gold Rush for big chain detonations
      if (!windowHasType('bore_bomb')) {
        injectBonus(pickFrom(earthCols), 'bore_bomb');
      }

      if (rel % 2 === 0) {
        injectBonus(pickFrom(earthCols), 'bore_bomb');
      }

      // Populate outer cavern lanes too so blasting sideways keeps chaining cleanly
      injectBonus(pickFrom(outerEarthCols), 'bore_bomb');

      // Mix in Jackhammers and Flares every 3 rows inside Rick's window
      if (rel % 3 === 0 && !windowHasType('sharp_edge')) {
        injectBonus(pickFrom(earthCols), 'sharp_edge');
      }

      if (rel % 3 === 1 && !windowHasType('lantern_flare')) {
        injectBonus(pickFrom(earthCols), 'lantern_flare');
      }

      // Sprinkle extra 2x coin piles across Rick's window and outer lanes
      if (rel % 2 === 0) {
        injectBonus(pickFrom(earthCols), 'loot');
      }
      if (rel % 3 === 2) {
        injectBonus(pickFrom(outerEarthCols), 'loot');
      }
    }
  }

  private clearGoldRushBonusTiles(): void {
    const pLeft = this.player.x;
    const pRight = this.player.x + PLAYER_WIDTH;
    const pTop = this.player.y;
    const pBottom = this.player.y + PLAYER_HEIGHT;

    revertGoldRushBonusTiles(this.rows, Math.random, {
      zoneSegments: this.generator.getZoneSegments(),
      isOverlappingPlayer: (r, c) => {
        const tLeft = c * TILE_SIZE;
        const tRight = tLeft + TILE_SIZE;
        const tTop = r * TILE_SIZE;
        const tBottom = tTop + TILE_SIZE;
        return pRight > tLeft && pLeft < tRight && pBottom > tTop && pTop < tBottom;
      },
      onTileReverted: (r, c) => {
        const cy = r * TILE_SIZE + TILE_SIZE / 2;
        if (cy >= this.cameraY - TILE_SIZE && cy <= this.cameraY + this.viewHeight + TILE_SIZE) {
          this.spawnParticles(c * TILE_SIZE + TILE_SIZE / 2, cy, '#facc15', 4);
        }
      },
    });

    // Also dissolve any mid-air/settled Gold Rush bonus pickups
    for (let i = this.fallingPickups.length - 1; i >= 0; i--) {
      const p = this.fallingPickups[i];
      if (!p.goldRushBonus) continue;
      if (p.y >= this.cameraY - TILE_SIZE && p.y <= this.cameraY + this.viewHeight + TILE_SIZE) {
        this.spawnParticles(p.x, p.y, '#facc15', 4);
      }
      this.fallingPickups.splice(i, 1);
    }

    // Ensure suspicion starts clean at 0 and fall speed returns to normal cap when Gold Rush ends
    this.suspicion = 0;
    this.player.vy = Math.min(MAX_FALL_SPEED, this.player.vy);
    if (this.mobAlerted) {
      this.collapseY = Math.min(this.collapseY, this.player.y - TILE_SIZE * 2);
    }

    this.addFloatingText(
      this.player.x + PLAYER_WIDTH / 2,
      this.player.y - 20,
      'GOLD RUSH OVER!',
      '#cbd5e1'
    );
    this.emitHud();
  }

  private materialForTile(type: Tile['type']): DigMaterial {
    if (type === 'root') return 'root';
    if (type === 'coffin') return 'wood';
    if (type === 'rock' || type === 'ruin_stone' || type === 'hellstone') return 'stone';
    return 'dirt';
  }

  private colorForTile(type: Tile['type']): string {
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
      case 'tar_oil':
        return '#1c1917';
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
      default:
        return '#6b4c35';
    }
  }

  private render(): void {
    if (!this.ctx || !this.canvas) return;
    const depthMeters = this.getDepthMeters();

    renderGame(this.ctx, {
      phase: this.phase,
      introBeat: this.introBeat,
      time: this.time,
      rows: this.rows,
      player: this.player,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      collapseY: this.collapseY,
      spotlightX: this.spotlightX,
      suspicion: this.suspicion,
      flareBlindTimer: this.flareBlindTimer,
      storedFlares: this.storedFlares,
      sharpEdgeTimer: this.sharpEdgeTimer,
      goldRushTimer: this.goldRushTimer,
      moonshineTimer: this.moonshineTimer,
      moonshineGrace: this.moonshineGrace,
      graceInvulnTimer: this.graceInvulnTimer,
      nauseaTimer: this.nauseaTimer,
      enlightenedActive: this.enlightenedActive,
      enlightenedChain: this.enlightenedChain,
      hangoverTimer: this.hangoverTimer,
      pukeTimer: this.pukeTimer,
      tarBlindTimer: this.tarBlindTimer,
      shockTimer: this.shockTimer,
      shakeAmount: this.shakeAmount,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      fallingRubble: this.fallingRubble,
      fallingPickups: this.fallingPickups,
      critters: this.critters,
      nearEscapeHatch: this.nearEscapeHatch,
      depthMeters,
      bestDepthMeters: this.initialBestDepth >= 20 ? this.initialBestDepth : 0,
      passedBestDepth: this.passedBestDepth,
      zoneSegments: this.generator.getZoneSegments(),
      deathSequence: this.deathSequence,
      aimTarget: this.computeAimTarget(),
      mobAlerted: this.mobAlerted,
      mobBark: this.mobBark,
      activeFlares: this.activeFlares,
      flareBursts: this.flareBursts,
      discardedTools: this.discardedTools,
      ricochetBullets: this.ricochetBullets,
      boreBlasts: this.boreBlasts,
      tntBlasts: this.tntBlasts,
      shockArcs: this.shockArcs,
      touchStick: this.touchStick,
      viewHeight: this.viewHeight,
    });
  }

  getHudSnapshot(): HudSnapshot {
    const depthMeters = this.getDepthMeters();
    const stratum = this.generator.getStratumForDepth(depthMeters);
    const heatDist = this.mobAlerted
      ? Math.max(0, Math.round((this.player.y - this.collapseY) / TILE_SIZE))
      : Math.max(0, MOB_ALERT_DEPTH_METERS - depthMeters);

    return {
      phase: this.phase,
      depthMeters,
      score: Math.round(this.score),
      combo: this.combo,
      maxCombo: this.maxCombo,
      durationSeconds: this.durationSeconds,
      suspicion: Math.round(this.suspicion),
      heatDistanceMeters: heatDist,
      stratum,
      stratumLabel: STRATA_CONFIG[stratum].label,
      sharpEdgeTimer: this.sharpEdgeTimer,
      flareBlindTimer: this.flareBlindTimer,
      storedFlares: this.storedFlares,
      goldRushCharge: Math.round(this.goldRushCharge),
      goldRushTimer: this.goldRushTimer,
      moonshineTimer: this.moonshineTimer,
      moonshineGrace: this.moonshineGrace,
      nauseaTimer: this.nauseaTimer,
      enlightenedStreakSeconds: this.currentEnlightenedSeconds,
      longestEnlightenedSeconds: this.longestEnlightenedSeconds,
      enlightenedActive: this.enlightenedActive,
      enlightenedChain: this.enlightenedChain,
      hangoverTimer: this.hangoverTimer,
      pukeTimer: this.pukeTimer,
      flinchTimer: this.flinchTimer,
      tarBlindTimer: this.tarBlindTimer,
      shockTimer: this.shockTimer,
      nearEscapeHatch: this.nearEscapeHatch,
      checkpointsReached: this.checkpointsReached,
      obstaclesCleared: this.obstaclesCleared,
      coffinsSmashed: this.coffinsSmashed,
      lastRun: this.lastRun,
      introBeat: this.introBeat,
      muted: soundFx.isMuted(),
      mobAlerted: this.mobAlerted,
      controlMode: this.controlMode,
    };
  }

  private emitHud(): void {
    this.onHudUpdate(this.getHudSnapshot());
  }
}
