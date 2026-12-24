import { soundFx } from './audio';
import {
  CANVAS_HEIGHT,
  ENLIGHTENED_DURATION,
  ESCAPE_SCORE_MULTIPLIER,
  HANGOVER_DURATION,
  LIFE_BREAK_FREEZE_DURATION,
  MAX_FALL_SPEED,
  MAX_MOBILE_CANVAS_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  STARTING_EXTRA_LIVES,
  SURFACE_GROUND_ROW,
  SURFACE_LOITER_LIMIT_SECONDS,
  TILE_SIZE,
  pickCauseQuip,
} from './constants';
import { WorldGenerator } from './generator';
import { renderGame } from './renderer';
import { loadGuestProfile, saveControlMode, saveGuestRun, toLocalDateTag } from './storage';
import type {
  CauseOfEnd,
  ControlMode,
  GamePhase,
  HudSnapshot,
  RunStats,
} from './types';
import {
  crushCritter,
  maybeUnearthCritter,
  populateCrittersForRows,
  updateCritters,
} from './engine/critters';
import { populateDigwormsForRows, updateDigworms } from './engine/worms';
import {
  breakTile,
  collectPickup,
  computeAimTarget,
  handleDigging,
  handleEnlightenedFusionOrChain,
  updateKeyboardAimAngle,
} from './engine/digging';
import { updateDeathSequence, updateEffects } from './engine/effects';
import {
  activateGoldRush,
  addGoldRushCharge,
  boostRowsForGoldRush,
  clearGoldRushBonusTiles,
} from './engine/goldRush';
import {
  armShockRelic,
  checkTileOverlaps,
  collapseFloatingCoffinsInRegion,
  detonateBileSacExplosion,
  detonateBoreBomb,
  detonateDynamite,
  releaseUnsupportedPickupsInRegion,
  triggerAcidHangover,
  triggerTarBlindness,
  triggerUnsupportedGravelInRegion,
  updateWorldHazards,
} from './engine/hazards';
import {
  computeTargetCameraX,
  resolveVerticalCollisions,
  updatePlayerMovement,
} from './engine/movement';
import {
  detonateFlareAtLight,
  launchFlare,
  triggerMobBark,
  updatePressure,
} from './engine/pressure';
import {
  type ControlState,
  type EngineOps,
  type EngineState,
  addFloatingText,
  buildHudSnapshot,
  createInitialEngineState,
  createInitialPlayer,
  getDepthMeters,
  isEnlightenedActive,
  isInvulnerable,
  spawnParticles,
} from './engine/state';

export type { ControlState };

export class DiggerGameEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private lastTimestamp = 0;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onRunComplete: (run: RunStats) => void;
  private onRunStart?: (runId: string) => void;

  private s: EngineState = createInitialEngineState();
  private ops: EngineOps;
  private needsPausedRender = true;
  private hudSyncAccumulator = 0;

  constructor(
    onHudUpdate: (hud: HudSnapshot) => void,
    onRunComplete: (run: RunStats) => void,
    onRunStart?: (runId: string) => void
  ) {
    this.onHudUpdate = onHudUpdate;
    this.onRunComplete = onRunComplete;
    this.onRunStart = onRunStart;
    this.ops = {
      emitHud: () => this.emitHud(),
      finishRun: (cause, impactX, impactY) => this.finishRun(cause, impactX, impactY),
      completeDeathToGameOver: () => this.completeDeathToGameOver(),
      tryConsumeMoonshineGrace: (cause, impactX, impactY) =>
        this.tryConsumeMoonshineGrace(cause, impactX, impactY),
      notifyRunStart: () => this.notifyRunStart(),
      resolveVerticalCollisions: () => resolveVerticalCollisions(this.s),
      checkTileOverlaps: () => checkTileOverlaps(this.s, this.ops),
      updateKeyboardAimAngle: () => updateKeyboardAimAngle(this.s),
      computeAimTarget: () => computeAimTarget(this.s),
      breakTile: (row, col, tile) => breakTile(this.s, this.ops, row, col, tile),
      collectPickup: (type, worldX, worldY, row, col, isGolden, checkpointRoom) =>
        collectPickup(this.s, this.ops, type, worldX, worldY, row, col, isGolden, checkpointRoom),
      handleEnlightenedFusionOrChain: (worldX, worldY, source, alreadyCombined) =>
        handleEnlightenedFusionOrChain(this.s, this.ops, worldX, worldY, source, alreadyCombined),
      addGoldRushCharge: (amount) => addGoldRushCharge(this.s, this.ops, amount),
      activateGoldRush: () => activateGoldRush(this.s, this.ops),
      boostRowsForGoldRush: () => boostRowsForGoldRush(this.s),
      clearGoldRushBonusTiles: () => clearGoldRushBonusTiles(this.s, this.ops),
      releaseUnsupportedPickupsInRegion: (minRow, maxRow, minCol, maxCol, withBlastPop) =>
        releaseUnsupportedPickupsInRegion(this.s, minRow, maxRow, minCol, maxCol, withBlastPop),
      collapseFloatingCoffinsInRegion: (minRow, maxRow, minCol, maxCol) =>
        collapseFloatingCoffinsInRegion(this.s, minRow, maxRow, minCol, maxCol),
      triggerUnsupportedGravelInRegion: (minRow, maxRow, minCol, maxCol, fuseSeconds) =>
        triggerUnsupportedGravelInRegion(this.s, minRow, maxRow, minCol, maxCol, fuseSeconds),
      triggerTarBlindness: (x, y, immediate) => triggerTarBlindness(this.s, this.ops, x, y, immediate),
      triggerAcidHangover: (x, y, immediate) => triggerAcidHangover(this.s, this.ops, x, y, immediate),
      armShockRelic: (tile, r, c) => armShockRelic(this.s, tile, r, c),
      detonateBoreBomb: (centerRow, centerCol, golden, chainDepth, dirRow, dirCol) =>
        detonateBoreBomb(this.s, this.ops, centerRow, centerCol, golden, chainDepth, dirRow, dirCol),
      detonateDynamite: (centerRow, centerCol, chainDepth) =>
        detonateDynamite(this.s, this.ops, centerRow, centerCol, chainDepth),
      triggerMobBark: (category, tone, duration, force) =>
        triggerMobBark(this.s, category, tone, duration, force),
      launchFlare: (originX, originY, announcement) =>
        launchFlare(this.s, originX, originY, announcement),
      detonateFlareAtLight: (x, y) => detonateFlareAtLight(this.s, this.ops, x, y),
      populateCrittersForRows: (startRow, endRow) =>
        populateCrittersForRows(this.s, startRow, endRow),
      maybeUnearthCritter: (row, col) => maybeUnearthCritter(this.s, row, col),
      crushCritter: (cr, verb, basePoints) => crushCritter(this.s, this.ops, cr, verb, basePoints),
      detonateBileSac: (cr, verb, basePoints, selfDetonated, chainDepth) =>
        detonateBileSacExplosion(this.s, this.ops, cr, verb, basePoints, selfDetonated, chainDepth),
    };
    this.resetWorld('title');
  }

  attachRunToken(runId: string, runToken: string): void {
    if (!runId || !runToken) return;
    if (this.s.currentRunId === runId) {
      this.s.currentRunToken = runToken;
    }
    if (this.s.pendingRun && this.s.pendingRun.id === runId) {
      this.s.pendingRun.runToken = runToken;
    }
    if (this.s.lastRun && this.s.lastRun.id === runId) {
      this.s.lastRun.runToken = runToken;
    }
  }

  private notifyRunStart(): void {
    if (this.s.runStartNotified || !this.s.currentRunId) return;
    this.s.runStartNotified = true;
    this.onRunStart?.(this.s.currentRunId);
  }

  attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    if (canvas.height !== this.s.viewHeight) {
      canvas.height = this.s.viewHeight;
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
    if (clamped === this.s.viewHeight) return;
    this.s.viewHeight = clamped;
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
    soundFx.unlock();
    this.resetWorld('intro');
    this.s.introBeat = 0;
    this.emitHud();
  }

  advanceIntroOrStart(): void {
    soundFx.unlock();
    if (this.s.phase === 'title') {
      this.startIntro();
      return;
    }
    if (this.s.phase === 'intro') {
      if (this.s.introBeat < 3) {
        this.s.introBeat += 1;
        this.emitHud();
      } else {
        this.beginPlay();
      }
    }
  }

  prevIntroBeat(): void {
    if (this.s.phase === 'intro' && this.s.introBeat > 0) {
      this.s.introBeat -= 1;
      this.emitHud();
    }
  }

  setIntroBeat(index: number): void {
    if (this.s.phase === 'intro') {
      this.s.introBeat = Math.max(0, Math.min(3, Math.floor(index)));
      this.emitHud();
    }
  }

  skipIntroToPlay(): void {
    soundFx.unlock();
    this.resetWorld('playing');
    this.emitHud();
  }

  private beginPlay(): void {
    this.s.phase = 'playing';
    this.notifyRunStart();
    this.emitHud();
  }

  togglePause(): void {
    if (this.s.phase === 'playing') {
      this.s.phase = 'paused';
      this.needsPausedRender = true;
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      this.emitHud();
    } else if (this.s.phase === 'paused') {
      soundFx.unlock();
      this.s.phase = 'playing';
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
    if (!Number.isFinite(bestDepth) || bestDepth <= this.s.initialBestDepth) return;
    this.s.initialBestDepth = bestDepth;
    if (getDepthMeters(this.s) > bestDepth) {
      this.s.passedBestDepth = true;
    }
  }

  setControlMode(mode: ControlMode): void {
    if (this.s.controlMode === mode) return;
    this.s.controlMode = mode;
    saveControlMode(mode);
    if (mode === 'keyboard') {
      this.clearPointer();
    }
    this.emitHud();
  }

  toggleControlMode(): void {
    this.setControlMode(this.s.controlMode === 'keyboard' ? 'mouse_keyboard' : 'keyboard');
  }

  triggerEscape(): void {
    if (this.s.phase === 'playing' && this.s.nearEscapeHatch) {
      this.finishRun('escaped');
    }
  }

  triggerFlare(): boolean {
    if (this.s.phase !== 'playing') return false;
    soundFx.unlock();
    const originX = this.s.player.x + PLAYER_WIDTH / 2;
    const originY = this.s.player.y + 8;
    if (this.s.storedFlares <= 0) {
      if (this.s.emptyFlareHintCooldown <= 0) {
        this.s.emptyFlareHintCooldown = 0.9;
        addFloatingText(this.s, originX, originY - 12, 'NO FLARES!', '#94a3b8');
      }
      return false;
    }
    if (this.s.flareCooldown > 0) return false;
    this.s.storedFlares--;
    this.s.flareCooldown = 0.75;
    launchFlare(this.s, originX, originY, 'FLARE AWAY!');
    this.emitHud();
    return true;
  }

  skipDeathToGameOver(): void {
    if (this.s.phase === 'dying') {
      this.completeDeathToGameOver();
    }
  }

  setControl(key: keyof ControlState, active: boolean): void {
    const prev = this.s.controls[key];
    this.s.controls[key] = active;

    if (active && !prev) {
      if (key === 'up') this.s.jumpQueued = true;
      if (key === 'powerDig') this.s.powerQueued = true;
      if (key === 'escape') this.triggerEscape();
    }
  }

  resetControls(): void {
    this.s.controls = {
      left: false,
      right: false,
      down: false,
      up: false,
      powerDig: false,
      escape: false,
    };
    this.s.pointer.down = false;
    this.s.pointer.powerQueued = false;
    this.s.pointer.moveImpulseTimer = 0;
    this.s.touchStick.active = false;
    this.s.touchStick.pointerId = -1;
    this.s.touchStick.jumpTriggered = false;
  }

  startTouchDrag(pointerId: number, canvasX: number, canvasY: number): void {
    this.s.touchStick.active = true;
    this.s.touchStick.pointerId = pointerId;
    this.s.touchStick.anchorX = canvasX;
    this.s.touchStick.anchorY = canvasY;
    this.s.touchStick.currentX = canvasX;
    this.s.touchStick.currentY = canvasY;
    this.s.touchStick.jumpTriggered = false;
  }

  moveTouchDrag(pointerId: number, canvasX: number, canvasY: number): void {
    if (!this.s.touchStick.active || this.s.touchStick.pointerId !== pointerId) return;
    this.s.touchStick.currentX = canvasX;
    this.s.touchStick.currentY = canvasY;
  }

  endTouchDrag(pointerId: number): void {
    if (!this.s.touchStick.active || this.s.touchStick.pointerId !== pointerId) return;
    this.s.touchStick.active = false;
    this.s.touchStick.pointerId = -1;
    this.s.touchStick.jumpTriggered = false;
  }

  setPointerState(
    canvasX: number,
    canvasY: number,
    down: boolean,
    triggerPower = false
  ): void {
    if (this.s.controlMode === 'keyboard') return;
    this.s.pointer.active = true;
    this.s.pointer.canvasX = canvasX;
    this.s.pointer.canvasY = canvasY;
    this.s.pointer.down = down;
    this.s.pointer.moveImpulseTimer = 0.14;
    if (triggerPower) {
      this.s.pointer.powerQueued = true;
    }
  }

  updatePointerPosition(canvasX: number, canvasY: number): void {
    if (this.s.controlMode === 'keyboard') return;
    this.s.pointer.active = true;
    this.s.pointer.canvasX = canvasX;
    this.s.pointer.canvasY = canvasY;
  }

  releasePointer(): void {
    this.s.pointer.down = false;
  }

  clearPointer(): void {
    this.s.pointer.active = false;
    this.s.pointer.down = false;
    this.s.pointer.powerQueued = false;
  }

  private resetWorld(targetPhase: GamePhase): void {
    this.s.phase = targetPhase;
    this.s.currentRunId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.s.currentRunToken = undefined;
    this.s.runStartNotified = false;
    this.s.generator = new WorldGenerator();
    this.s.rows = this.s.generator.generateRows(0, 60);
    this.s.player = createInitialPlayer();
    this.s.cameraX = computeTargetCameraX(this.s);
    this.s.cameraY = 0;
    this.s.cameraCreepOffset = 0;
    this.s.stallTimer = 0;
    this.s.surfaceLoiterTimer = 0;
    this.s.stallRefY = this.s.player.y;
    this.s.collapseY = (SURFACE_GROUND_ROW - 2) * TILE_SIZE;
    this.s.spotlightX = PLAYFIELD_WIDTH / 2;
    this.s.suspicion = 0;
    this.s.mobAlerted = false;
    this.s.mobBark = null;
    this.s.mobBarkCooldown = 0;
    this.s.sharpEdgeTimer = 0;
    this.s.flareBlindTimer = 0;
    this.s.storedFlares = 0;
    this.s.flareCooldown = 0;
    this.s.emptyFlareHintCooldown = 0;
    this.s.goldRushCharge = 0;
    this.s.goldRushTimer = 0;
    this.s.moonshineTimer = 0;
    this.s.moonshineGrace = false;
    this.s.extraLives = STARTING_EXTRA_LIVES;
    this.s.turboDigTimer = 0;
    this.s.graceInvulnTimer = 0;
    this.s.nauseaTimer = 0;
    this.s.currentEnlightenedSeconds = 0;
    this.s.longestEnlightenedSeconds = 0;
    this.s.currentGoldRushSeconds = 0;
    this.s.longestGoldRushSeconds = 0;
    this.s.soberSeconds = 0;
    this.s.enlightenedActive = false;
    this.s.enlightenedChain = 0;
    this.s.hangoverTimer = 0;
    this.s.pukeTimer = 0;
    this.s.flinchTimer = 0;
    this.s.tarBlindTimer = 0;
    this.s.tarSplashCooldown = 0;
    this.s.acidSplashCooldown = 0;
    this.s.shockTimer = 0;
    this.s.durationSeconds = 0;
    this.s.score = 0;
    this.s.combo = 1;
    this.s.maxCombo = 1;
    this.s.comboTimer = 0;
    soundFx.updateStreakChoir(0);
    this.s.maxDepthRow = SURFACE_GROUND_ROW - 1;
    this.s.initialBestDepth = loadGuestProfile().bestDepth;
    this.s.passedBestDepth = false;
    this.s.obstaclesCleared = 0;
    this.s.coffinsSmashed = 0;
    this.s.checkpointsReached = 0;
    this.s.lastCheckpointDepth = 0;
    this.s.sealedCheckpointRooms.clear();
    this.s.digCooldown = 0;
    this.s.coyoteTimer = 0;
    this.s.jumpQueued = false;
    this.s.powerQueued = false;
    this.s.shakeAmount = 0;
    this.s.particles = [];
    this.s.floatingTexts = [];
    this.s.fallingRubble = [];
    this.s.fallingPickups = [];
    this.s.critters = [];
    populateCrittersForRows(this.s, SURFACE_GROUND_ROW + 2, this.s.rows.length - 1);
    this.s.digworms = [];
    populateDigwormsForRows(this.s, SURFACE_GROUND_ROW + 4, this.s.rows.length - 1);
    this.s.creatureGibs = [];
    this.s.lizardProjectiles = [];
    this.s.activeFlares = [];
    this.s.flareBursts = [];
    this.s.discardedTools = [];
    this.s.ricochetBullets = [];
    this.s.boreBlasts = [];
    this.s.tntBlasts = [];
    this.s.shockArcs = [];
    this.s.gasClouds = [];
    this.s.pendingChainBlasts = [];
    this.s.knockbackVx = 0;
    this.s.mobShotCooldown = 0;
    this.s.goldDeflectCooldown = 0;
    this.s.nearEscapeHatch = false;
    this.s.pendingRun = null;
    this.s.deathSequence = null;
    this.s.lifeLostFreezeTimer = 0;
    this.s.lifeBreakFx = null;
    this.needsPausedRender = true;
    this.resetControls();
    if (targetPhase === 'playing') {
      this.notifyRunStart();
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    const startNow = performance.now();
    this.lastTimestamp = startNow;
    let lastRenderTime = startNow - 20;

    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      const isAnimatedPhase = this.s.phase === 'playing' || this.s.phase === 'dying';
      if (isAnimatedPhase) {
        // Keep 60Hz monitors at full rate (~16.7ms >= 12.5ms) while halving Skia load on 120Hz/144Hz displays.
        if (now - lastRenderTime >= 12.5) {
          this.render();
          lastRenderTime = now;
        }
      } else if (this.needsPausedRender) {
        this.render();
        lastRenderTime = now;
        this.needsPausedRender = false;
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  step(dt: number): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.update(clampedDt);
  }

  private update(dt: number): void {
    if (this.s.phase === 'dying') {
      this.s.time += dt;
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      updateDeathSequence(this.s, this.ops, dt);
      updateEffects(this.s, this.ops, dt);
      return;
    }

    if (this.s.phase !== 'playing') {
      soundFx.updateMusic(null);
      soundFx.updateStreakChoir(0);
      return;
    }

    if (this.s.lifeLostFreezeTimer > 0) {
      this.s.lifeLostFreezeTimer = Math.max(0, this.s.lifeLostFreezeTimer - dt);
      if (this.s.lifeBreakFx) {
        this.s.lifeBreakFx.timer = Math.min(
          this.s.lifeBreakFx.duration,
          this.s.lifeBreakFx.timer + dt
        );
        if (this.s.lifeLostFreezeTimer === 0) {
          this.s.lifeBreakFx = null;
          this.emitHud();
        }
      }
      return;
    }

    this.s.time += dt;

    this.s.durationSeconds += dt;
    if (this.s.digCooldown > 0) this.s.digCooldown = Math.max(0, this.s.digCooldown - dt);
    if (this.s.player.digSwingTimer > 0) {
      this.s.player.digSwingTimer = Math.max(0, this.s.player.digSwingTimer - dt);
    }
    if (this.s.player.powerStrikeTimer > 0) {
      this.s.player.powerStrikeTimer = Math.max(0, this.s.player.powerStrikeTimer - dt);
    }
    if (this.s.turboDigTimer > 0) {
      this.s.turboDigTimer = Math.max(0, this.s.turboDigTimer - dt);
      if (this.s.turboDigTimer === 0) {
        addFloatingText(
          this.s,
          this.s.player.x + PLAYER_WIDTH / 2,
          this.s.player.y - 20,
          'TURBO AUGER COOLED DOWN',
          '#94a3b8'
        );
      }
    }
    if (this.s.sharpEdgeTimer > 0) {
      this.s.sharpEdgeTimer = Math.max(0, this.s.sharpEdgeTimer - dt);
      if (this.s.sharpEdgeTimer === 0) {
        const px = this.s.player.x + PLAYER_WIDTH / 2;
        const py = this.s.player.y + PLAYER_HEIGHT / 2;
        this.s.discardedTools.push({
          x: px,
          y: py,
          vx: -this.s.player.facing * 135,
          vy: -250,
          rot: this.s.player.aimAngle,
          vrot: -this.s.player.facing * 10,
          life: 0.95,
          maxLife: 0.95,
        });
        soundFx.playDig('clang');
        addFloatingText(this.s, px, py - 22, 'OUT OF FUEL!', '#fb923c');
      }
    }
    if (this.s.flareBlindTimer > 0) this.s.flareBlindTimer = Math.max(0, this.s.flareBlindTimer - dt);
    if (this.s.flareCooldown > 0) this.s.flareCooldown = Math.max(0, this.s.flareCooldown - dt);
    if (this.s.emptyFlareHintCooldown > 0) {
      this.s.emptyFlareHintCooldown = Math.max(0, this.s.emptyFlareHintCooldown - dt);
    }
    if (this.s.goldRushTimer > 0) {
      this.s.goldRushTimer = Math.max(0, this.s.goldRushTimer - dt);
      if (this.s.goldRushTimer === 0) {
        this.s.goldRushCharge = 0;
        clearGoldRushBonusTiles(this.s, this.ops);
      }
    }
    if (this.s.graceInvulnTimer > 0) {
      this.s.graceInvulnTimer = Math.max(0, this.s.graceInvulnTimer - dt);
    }
    if (this.s.pukeTimer > 0) {
      this.s.pukeTimer = Math.max(0, this.s.pukeTimer - dt);
    }
    if (this.s.flinchTimer > 0) {
      this.s.flinchTimer = Math.max(0, this.s.flinchTimer - dt);
    }
    if (this.s.tarBlindTimer > 0) {
      this.s.tarBlindTimer = Math.max(0, this.s.tarBlindTimer - dt);
    }
    if (this.s.tarSplashCooldown > 0) {
      this.s.tarSplashCooldown = Math.max(0, this.s.tarSplashCooldown - dt);
    }
    if (this.s.acidSplashCooldown > 0) {
      this.s.acidSplashCooldown = Math.max(0, this.s.acidSplashCooldown - dt);
    }
    if (this.s.shockTimer > 0) {
      if (isEnlightenedActive(this.s) || this.s.goldRushTimer > 0) {
        this.s.shockTimer = 0;
      } else {
        this.s.shockTimer = Math.max(0, this.s.shockTimer - dt);
      }
    }
    const prevMoonshine = this.s.moonshineTimer;
    if (this.s.moonshineTimer > 0) {
      this.s.moonshineTimer = Math.max(0, this.s.moonshineTimer - dt);
      if (this.s.moonshineTimer === 0) {
        this.s.moonshineGrace = false;
      }
    }
    if (this.s.nauseaTimer > 0) {
      this.s.nauseaTimer = Math.max(0, this.s.nauseaTimer - dt);
    }
    if (this.s.hangoverTimer > 0) {
      this.s.hangoverTimer = Math.max(0, this.s.hangoverTimer - dt);
    }
    const wasEnlightened = this.s.enlightenedActive;
    const canBeEnlightenedNow =
      this.s.hangoverTimer <= 0 && this.s.moonshineTimer > 0 && this.s.nauseaTimer > 0;
    const stillEnlightened =
      canBeEnlightenedNow || (wasEnlightened && this.s.goldRushTimer > 0);
    this.s.enlightenedActive = stillEnlightened;

    if (!wasEnlightened && stillEnlightened) {
      // Hangover just expired while both Moonshine and Nausea II remained active -> fuse cleanly
      const px = this.s.player.x + PLAYER_WIDTH / 2;
      const py = this.s.player.y + PLAYER_HEIGHT / 2;
      const synced = Math.max(this.s.moonshineTimer, this.s.nauseaTimer, ENLIGHTENED_DURATION);
      this.s.moonshineTimer = synced;
      this.s.nauseaTimer = synced;
      this.s.suspicion = 0;
      this.s.moonshineGrace = false;
      handleEnlightenedFusionOrChain(this.s, this.ops, px, py, 'mushroom', false);
    }

    if (wasEnlightened && !stillEnlightened) {
      this.s.hangoverTimer = HANGOVER_DURATION;
      this.s.moonshineGrace = false;
      this.s.graceInvulnTimer = Math.max(this.s.graceInvulnTimer, 1.0);
      soundFx.playEnlightenedEnd();
      const px = this.s.player.x + PLAYER_WIDTH / 2;
      const py = this.s.player.y + PLAYER_HEIGHT / 2;
      spawnParticles(this.s, px, py, '#c084fc', 10);
      spawnParticles(this.s, px, py, '#94a3b8', 8);
      addFloatingText(this.s, 
        px,
        this.s.player.y - 22,
        `HANGOVER! (${HANGOVER_DURATION}s) • 1s GRACE`,
        '#cbd5e1'
      );
    } else if (
      prevMoonshine > 0 &&
      this.s.moonshineTimer === 0 &&
      this.s.goldRushTimer <= 0 &&
      !stillEnlightened
    ) {
      this.s.moonshineGrace = false;
      addFloatingText(this.s, 
        this.s.player.x + PLAYER_WIDTH / 2,
        this.s.player.y - 18,
        'MOONSHINE WORE OFF!',
        '#94a3b8'
      );
    }

    if (stillEnlightened) {
      this.s.currentEnlightenedSeconds += dt;
      if (this.s.currentEnlightenedSeconds > this.s.longestEnlightenedSeconds) {
        this.s.longestEnlightenedSeconds = this.s.currentEnlightenedSeconds;
      }
    } else {
      this.s.currentEnlightenedSeconds = 0;
      this.s.enlightenedChain = 0;
    }

    if (this.s.goldRushTimer > 0) {
      this.s.currentGoldRushSeconds += dt;
      if (this.s.currentGoldRushSeconds > this.s.longestGoldRushSeconds) {
        this.s.longestGoldRushSeconds = this.s.currentGoldRushSeconds;
      }
    } else {
      this.s.currentGoldRushSeconds = 0;
    }

    if (
      !stillEnlightened &&
      this.s.moonshineTimer <= 0 &&
      this.s.nauseaTimer <= 0 &&
      this.s.hangoverTimer <= 0
    ) {
      this.s.soberSeconds += dt;
    }

    soundFx.updateMusic({
      moonshine: this.s.moonshineTimer > 0 || this.s.enlightenedActive,
      mushroom: this.s.nauseaTimer > 0 || this.s.enlightenedActive,
      goldRush: this.s.goldRushTimer > 0,
    });
    soundFx.updateStreakChoir(this.s.enlightenedActive ? this.s.enlightenedChain : 0);
    if (this.s.mobShotCooldown > 0) this.s.mobShotCooldown = Math.max(0, this.s.mobShotCooldown - dt);
    if (this.s.goldDeflectCooldown > 0) {
      this.s.goldDeflectCooldown = Math.max(0, this.s.goldDeflectCooldown - dt);
    }
    if (Math.abs(this.s.knockbackVx) > 1) {
      this.s.knockbackVx *= Math.max(0, 1 - dt * 8.5);
    } else {
      this.s.knockbackVx = 0;
    }
    if (this.s.pointer.moveImpulseTimer > 0) {
      this.s.pointer.moveImpulseTimer = Math.max(0, this.s.pointer.moveImpulseTimer - dt);
    }
    if (this.s.shakeAmount > 0) this.s.shakeAmount = Math.max(0, this.s.shakeAmount - dt * 28);
    if (this.s.comboTimer > 0) {
      this.s.comboTimer -= dt;
      if (this.s.comboTimer <= 0) this.s.combo = 1;
    }

    this.ensureRowsAhead();
    // Dig first so carved openings are immediately walkable on the same frame
    handleDigging(this.s, this.ops, dt);
    const wasGroundedBeforeMove = this.s.player.grounded;
    const preMoveVy = this.s.player.vy;
    updatePlayerMovement(this.s, this.ops, dt);
    const landedHardOrDropped = !wasGroundedBeforeMove && this.s.player.grounded && preMoveVy > 40;
    updateWorldHazards(this.s, this.ops, dt);
    updateCritters(this.s, this.ops, dt, landedHardOrDropped);
    updateDigworms(this.s, this.ops, dt);
    updatePressure(this.s, this.ops, dt);
    updateEffects(this.s, this.ops, dt);

    // Camera follows Rick smoothly both horizontally and downward (plus stall-creep push!)
    const targetCamX = computeTargetCameraX(this.s);
    this.s.cameraX += (targetCamX - this.s.cameraX) * Math.min(1, dt * 8.5);
    const baseTargetCamY = Math.max(0, this.s.player.y - this.s.viewHeight * 0.42);
    const targetCamY = baseTargetCamY + this.s.cameraCreepOffset;
    const camFollowY = this.s.player.vy > MAX_FALL_SPEED ? 16 : 8.5;
    this.s.cameraY += (targetCamY - this.s.cameraY) * Math.min(1, dt * camFollowY);
    // Keep Rick visible with look-ahead room during high-speed uncapped Gold Rush plummets
    if (this.s.player.vy > MAX_FALL_SPEED) {
      const minFastFallCamY = Math.max(0, this.s.player.y - this.s.viewHeight * 0.56);
      if (this.s.cameraY < minFastFallCamY) {
        this.s.cameraY = minFastFallCamY;
      }
    }

    this.hudSyncAccumulator += dt;
    if (this.hudSyncAccumulator >= 0.1) {
      this.hudSyncAccumulator = 0;
      this.emitHud();
    }
  }


  private ensureRowsAhead(): void {
    const horizonY = Math.max(this.s.cameraY + this.s.viewHeight, this.s.player.y + this.s.viewHeight);
    const neededRows = Math.ceil(horizonY / TILE_SIZE) + 28;
    if (this.s.rows.length < neededRows) {
      const startRow = this.s.rows.length;
      const nextChunk = this.s.generator.generateRows(
        startRow,
        neededRows + 10,
        this.s.goldRushTimer > 0
      );
      this.s.rows.push(...nextChunk);
      populateCrittersForRows(this.s, startRow, this.s.rows.length - 1);
      populateDigwormsForRows(this.s, startRow, this.s.rows.length - 1);
    }
  }

  private tryConsumeMoonshineGrace(
    cause: CauseOfEnd,
    impactX?: number,
    _impactY?: number
  ): boolean {
    if (
      cause === 'escaped' ||
      cause === 'cave_in' ||
      !this.s.moonshineGrace ||
      this.s.moonshineTimer <= 0
    ) {
      return false;
    }
    this.s.moonshineGrace = false;
    this.applyGraceRescue(
      cause,
      impactX,
      1.25,
      'LIQUID COURAGE! GRACE SAVED!',
      '#6ee7b7',
      '#34d399'
    );
    return true;
  }

  private tryConsumeExtraLife(
    cause: CauseOfEnd,
    impactX?: number,
    _impactY?: number
  ): boolean {
    if (cause === 'escaped' || cause === 'cave_in' || this.s.extraLives <= 0) {
      return false;
    }
    this.s.extraLives = Math.max(0, this.s.extraLives - 1);
    const px = this.s.player.x + PLAYER_WIDTH / 2;
    const py = this.s.player.y + PLAYER_HEIGHT / 2;
    this.s.lifeLostFreezeTimer = LIFE_BREAK_FREEZE_DURATION;
    this.s.lifeBreakFx = {
      timer: 0,
      duration: LIFE_BREAK_FREEZE_DURATION,
      remainingLives: this.s.extraLives,
      originX: px,
      originY: py,
    };
    const label =
      this.s.extraLives > 0
        ? `1-UP SAVED YOU! (${this.s.extraLives} LEFT)`
        : 'LAST CHANCE! (0 LIVES)';
    this.applyGraceRescue(cause, impactX, 1.75, label, '#fde047', '#f43f5e');
    return true;
  }

  private applyGraceRescue(
    cause: CauseOfEnd,
    impactX: number | undefined,
    invulnDuration: number,
    bannerText: string,
    textColor: string,
    particleColor: string
  ): void {
    this.s.graceInvulnTimer = Math.max(this.s.graceInvulnTimer, invulnDuration);
    this.s.flinchTimer = Math.max(this.s.flinchTimer, 0.65);
    this.s.shakeAmount = Math.max(this.s.shakeAmount, 7.5);
    soundFx.playDig('clang');
    soundFx.playRicochet();

    const px = this.s.player.x + PLAYER_WIDTH / 2;
    const py = this.s.player.y + PLAYER_HEIGHT / 2;
    spawnParticles(this.s, px, py, particleColor, 16);
    addFloatingText(this.s, px, py - 24, bannerText, textColor);

    if (cause === 'dynamite') {
      const pushDir = px >= (impactX ?? px) ? 1 : -1;
      this.s.knockbackVx = pushDir * 240;
      this.s.player.vy = -270;
      this.s.player.grounded = false;
    } else if (cause === 'steam_pipe' || cause === 'tar_fire') {
      this.s.player.vy = cause === 'tar_fire' ? -245 : -210;
      this.s.player.grounded = false;
    } else if (cause === 'digworm' || cause === 'lizard_shot' || cause === 'bile_spider') {
      const pushDir = px >= (impactX ?? px) ? 1 : -1;
      this.s.knockbackVx = pushDir * (cause === 'bile_spider' ? 240 : 220);
      this.s.player.vy = cause === 'bile_spider' ? -265 : cause === 'digworm' ? -245 : -195;
      this.s.player.grounded = false;
    } else if (cause === 'spotlight') {
      this.s.suspicion = 0;
    } else if (cause === 'tommy_gun') {
      this.s.surfaceLoiterTimer = Math.max(0, SURFACE_LOITER_LIMIT_SECONDS - 3.5);
      this.s.suspicion = 35;
    }

    this.emitHud();
  }

  private finishRun(cause: CauseOfEnd, impactX?: number, impactY?: number): void {
    if (this.s.phase === 'gameover' || this.s.phase === 'dying') return;
    if (cause !== 'escaped' && isInvulnerable(this.s)) return;
    if (this.tryConsumeMoonshineGrace(cause, impactX, impactY)) return;
    if (this.tryConsumeExtraLife(cause, impactX, impactY)) return;
    this.s.phase = 'dying';

    const escaped = cause === 'escaped';
    let escapeGain = 0;
    if (escaped) {
      const preEscapeScore = Math.round(this.s.score);
      const baseWithExitBonus = this.s.score + 500 + this.s.checkpointsReached * 200;
      const boostedScore = Math.round(baseWithExitBonus * ESCAPE_SCORE_MULTIPLIER);
      escapeGain = Math.max(0, boostedScore - preEscapeScore);
      this.s.score = boostedScore;
    }

    const depthMeters = getDepthMeters(this.s);
    const playedAt = new Date().toISOString();
    const run: RunStats = {
      id: this.s.currentRunId || `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      depthMeters,
      durationSeconds: Number(this.s.durationSeconds.toFixed(1)),
      obstaclesCleared: this.s.obstaclesCleared,
      coffinsSmashed: this.s.coffinsSmashed,
      score: Math.round(this.s.score),
      maxCombo: this.s.maxCombo,
      escaped,
      checkpointsReached: this.s.checkpointsReached,
      longestEnlightenedSeconds: Number(this.s.longestEnlightenedSeconds.toFixed(1)),
      longestGoldRushSeconds: Number(this.s.longestGoldRushSeconds.toFixed(1)),
      soberSeconds: Number(this.s.soberSeconds.toFixed(1)),
      endStratum: this.s.generator.getStratumForDepth(depthMeters),
      causeOfEnd: cause,
      endQuip: pickCauseQuip(cause),
      playedAt,
      dateTag: toLocalDateTag(playedAt),
      ...(this.s.currentRunToken ? { runToken: this.s.currentRunToken } : {}),
    };

    this.s.pendingRun = run;
    saveGuestRun(run);
    soundFx.playGameOver(escaped);

    const px = this.s.player.x + PLAYER_WIDTH / 2;
    const py = this.s.player.y + PLAYER_HEIGHT / 2;

    this.s.deathSequence = {
      cause,
      timer: 0,
      duration: escaped ? 0.75 : 1.15,
      originX: this.s.player.x,
      originY: this.s.player.y,
      hatOffsetY: -17,
      hatVy: -310,
      hatVx: -this.s.player.facing * 95,
      hatRot: 0,
      impactX,
      impactY,
    };

    if (cause === 'dynamite') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.s.player.vx = dir * 185;
      this.s.player.vy = -360;
      this.s.shakeAmount = 14;
      spawnParticles(this.s, px, py, '#f97316', 24);
      spawnParticles(this.s, px, py, '#3f3f46', 18);
      addFloatingText(this.s, px, py - 24, 'KABOOM!', '#fde047');
    } else if (cause === 'falling_rubble') {
      this.s.player.vx = 0;
      this.s.player.vy = 0;
      this.s.shakeAmount = 12;
      soundFx.playExplosion();
      spawnParticles(this.s, px, py, '#78716c', 22);
      spawnParticles(this.s, px, py, '#57534e', 14);
      addFloatingText(this.s, px, py - 24, 'SQUASHED!', '#f87171');
    } else if (cause === 'cave_in') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.s.player.vx = dir * 55;
      this.s.player.vy = -155;
      this.s.shakeAmount = 11;
      soundFx.playTommyBurst();
      spawnParticles(this.s, px, py, '#fde047', 14);
      spawnParticles(this.s, px, py, '#fb7185', 10);
      addFloatingText(this.s, px, py - 28, 'CORNERED!!', '#fb7185');
    } else if (cause === 'steam_pipe') {
      this.s.player.vx = 0;
      this.s.player.vy = 0;
      this.s.shakeAmount = 7;
      soundFx.playSteamVent(true);
      spawnParticles(this.s, px, py, '#f1f5f9', 24);
      addFloatingText(this.s, px, py - 24, 'SCALDED!', '#fb7185');
    } else if (cause === 'tar_fire') {
      this.s.player.vx = 0;
      this.s.player.vy = -120;
      this.s.shakeAmount = 9;
      soundFx.playExplosion();
      spawnParticles(this.s, px, py, '#ef4444', 20);
      spawnParticles(this.s, px, py, '#fbbf24', 16);
      addFloatingText(this.s, px, py - 24, 'TOASTED!', '#fb923c');
    } else if (cause === 'spotlight') {
      this.s.player.vx = 0;
      this.s.player.vy = 0;
      this.s.shakeAmount = 8;
      soundFx.playWarning();
      addFloatingText(this.s, px, py - 28, 'FREEZE!', '#ef4444');
    } else if (cause === 'tommy_gun') {
      this.s.player.vx = -65;
      this.s.player.vy = -170;
      this.s.shakeAmount = 10;
      spawnParticles(this.s, px, py, '#fde047', 12);
      addFloatingText(this.s, px, py - 28, 'RAT-A-TAT!!', '#fb7185');
    } else if (cause === 'digworm') {
      this.s.player.vx = 0;
      this.s.player.vy = -85;
      this.s.shakeAmount = 13;
      soundFx.playWormKill();
      spawnParticles(this.s, px, py, '#f43f5e', 20);
      spawnParticles(this.s, px, py, '#fde047', 8);
      addFloatingText(this.s, px, py - 26, 'CHOMPED!!', '#fb7185');
    } else if (cause === 'lizard_shot') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.s.player.vx = dir * 130;
      this.s.player.vy = -175;
      this.s.shakeAmount = 10;
      soundFx.playLizardShot();
      spawnParticles(this.s, px, py, '#4ade80', 18);
      spawnParticles(this.s, px, py, '#bbf7d0', 8);
      addFloatingText(this.s, px, py - 26, 'ZAPPED!!', '#4ade80');
    } else if (cause === 'spider_shock') {
      this.s.player.vx = 0;
      this.s.player.vy = -80;
      this.s.shakeAmount = 11;
      soundFx.playShockZap();
      spawnParticles(this.s, px, py, '#22d3ee', 20);
      spawnParticles(this.s, px, py, '#fde047', 10);
      addFloatingText(this.s, px, py - 26, 'BZZZT!!', '#67e8f9');
    } else if (cause === 'bile_spider') {
      const dir = px >= (impactX ?? px) ? 1 : -1;
      this.s.player.vx = dir * 150;
      this.s.player.vy = -190;
      this.s.shakeAmount = 13;
      soundFx.playAcidSplash();
      spawnParticles(this.s, px, py, '#eab308', 22);
      spawnParticles(this.s, px, py, '#84cc16', 14);
      spawnParticles(this.s, px, py, '#09090b', 10);
      addFloatingText(this.s, px, py - 28, 'RUPTURED!!', '#facc15');
    } else if (cause === 'escaped') {
      spawnParticles(this.s, px, py, '#34d399', 22);
      addFloatingText(
        this.s,
        px,
        py - 24,
        `ESCAPED! ${ESCAPE_SCORE_MULTIPLIER}x (+${escapeGain.toLocaleString()})`,
        '#34d399'
      );
    }

    this.emitHud();
  }

  private completeDeathToGameOver(): void {
    if (this.s.phase === 'gameover') return;
    this.s.phase = 'gameover';
    this.needsPausedRender = true;
    if (this.s.pendingRun) {
      this.s.lastRun = this.s.pendingRun;
      this.onRunComplete(this.s.pendingRun);
    }
    this.emitHud();
  }

  private render(): void {
    if (!this.ctx || !this.canvas) return;
    const depthMeters = getDepthMeters(this.s);

    renderGame(this.ctx, {
      phase: this.s.phase,
      introBeat: this.s.introBeat,
      time: this.s.time,
      rows: this.s.rows,
      player: this.s.player,
      cameraX: this.s.cameraX,
      cameraY: this.s.cameraY,
      collapseY: this.s.collapseY,
      spotlightX: this.s.spotlightX,
      suspicion: this.s.suspicion,
      flareBlindTimer: this.s.flareBlindTimer,
      storedFlares: this.s.storedFlares,
      sharpEdgeTimer: this.s.sharpEdgeTimer,
      goldRushTimer: this.s.goldRushTimer,
      moonshineTimer: this.s.moonshineTimer,
      moonshineGrace: this.s.moonshineGrace,
      extraLives: this.s.extraLives,
      turboDigTimer: this.s.turboDigTimer,
      graceInvulnTimer: this.s.graceInvulnTimer,
      nauseaTimer: this.s.nauseaTimer,
      enlightenedActive: this.s.enlightenedActive,
      enlightenedChain: this.s.enlightenedChain,
      hangoverTimer: this.s.hangoverTimer,
      pukeTimer: this.s.pukeTimer,
      tarBlindTimer: this.s.tarBlindTimer,
      shockTimer: this.s.shockTimer,
      shakeAmount: this.s.shakeAmount,
      particles: this.s.particles,
      floatingTexts: this.s.floatingTexts,
      fallingRubble: this.s.fallingRubble,
      fallingPickups: this.s.fallingPickups,
      critters: this.s.critters,
      digworms: this.s.digworms,
      creatureGibs: this.s.creatureGibs,
      lizardProjectiles: this.s.lizardProjectiles,
      nearEscapeHatch: this.s.nearEscapeHatch,
      depthMeters,
      bestDepthMeters: this.s.initialBestDepth >= 20 ? this.s.initialBestDepth : 0,
      passedBestDepth: this.s.passedBestDepth,
      zoneSegments: this.s.generator.getZoneSegments(),
      deathSequence: this.s.deathSequence,
      lifeBreakFx: this.s.lifeBreakFx,
      aimTarget: computeAimTarget(this.s),
      mobAlerted: this.s.mobAlerted,
      mobBark: this.s.mobBark,
      activeFlares: this.s.activeFlares,
      flareBursts: this.s.flareBursts,
      discardedTools: this.s.discardedTools,
      ricochetBullets: this.s.ricochetBullets,
      boreBlasts: this.s.boreBlasts,
      tntBlasts: this.s.tntBlasts,
      shockArcs: this.s.shockArcs,
      gasClouds: this.s.gasClouds,
      touchStick: this.s.touchStick,
      viewHeight: this.s.viewHeight,
    });
  }

  getHudSnapshot(): HudSnapshot {
    return buildHudSnapshot(this.s);
  }

  private emitHud(): void {
    this.onHudUpdate(this.getHudSnapshot());
  }
}
