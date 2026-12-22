import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiggerGameEngine } from './engine';
import { populateCrittersForRows, updateCritters } from './engine/critters';
import { carveBrushAt, canDigTile, swingAtTile } from './engine/digging';
import { checkTileOverlaps, detonateBoreBomb, detonateDynamite } from './engine/hazards';
import { updateEffects } from './engine/effects';
import { detonateFlareAtLight, launchFlare, updatePressure } from './engine/pressure';
import {
  createDigworm,
  isDigwormEligibleStratum,
  populateDigwormsForRows,
  updateDigworms,
} from './engine/worms';
import type { EngineOps, EngineState } from './engine/state';
import {
  BILE_SPIDER_CHASE_SPEED,
  ESCAPE_SCORE_MULTIPLIER,
  GRID_COLS,
  HANGOVER_DURATION,
  LOOT_ROOM_BUFF_TYPES,
  LOOT_ROOM_TURBO_DURATION,
  MAX_EXTRA_LIVES,
  MAX_STORED_FLARES,
  SHARP_EDGE_DURATION,
  STARTING_EXTRA_LIVES,
  SURFACE_LOITER_LIMIT_SECONDS,
  TAR_BLIND_DURATION,
  TILE_SIZE,
  TNT_FUSE_DURATION,
  VAULT_BRICK_HP,
  VAULT_CHEST_GOLD_RUSH_CHARGE,
} from './constants';
import { soundFx } from './audio';
import { createTile } from './generator';
import { clearGuestProfile } from './storage';
import type { Critter, HudSnapshot, RunStats } from './types';

function mockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

function stepFrames(engine: DiggerGameEngine, frames: number, dt = 1 / 60): void {
  for (let i = 0; i < frames; i++) {
    engine.step(dt);
  }
}

describe('DiggerGameEngine', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockStorage() },
      configurable: true,
    });
    clearGuestProfile();
  });

  it('progresses through title -> intro beats -> playing and notifies run start once', () => {
    const hudUpdates: HudSnapshot[] = [];
    const onRunStart = vi.fn();
    const engine = new DiggerGameEngine(
      (hud) => {
        hudUpdates.push(hud);
      },
      () => {},
      onRunStart
    );

    expect(engine.getHudSnapshot().phase).toBe('title');
    expect(onRunStart).not.toHaveBeenCalled();

    engine.advanceIntroOrStart();
    const latestHud = hudUpdates[hudUpdates.length - 1];
    expect(latestHud?.phase).toBe('intro');
    expect(latestHud?.introBeat).toBe(0);

    engine.advanceIntroOrStart();
    engine.advanceIntroOrStart();
    expect(engine.getHudSnapshot().introBeat).toBe(2);

    engine.prevIntroBeat();
    expect(engine.getHudSnapshot().introBeat).toBe(1);

    engine.setIntroBeat(3);
    engine.advanceIntroOrStart();

    expect(engine.getHudSnapshot().phase).toBe('playing');
    expect(onRunStart).toHaveBeenCalledTimes(1);
    const runId = onRunStart.mock.calls[0][0] as string;
    expect(runId.startsWith('run_')).toBe(true);
  });

  it('skips intro directly to playing and binds run tokens onto HUD and completed runs', () => {
    const completed: RunStats[] = [];
    const onRunStart = vi.fn();
    const engine = new DiggerGameEngine(
      () => {},
      (run) => completed.push(run),
      onRunStart
    );

    engine.skipIntroToPlay();
    expect(engine.getHudSnapshot().phase).toBe('playing');
    expect(engine.getHudSnapshot().extraLives).toBe(STARTING_EXTRA_LIVES);
    expect(onRunStart).toHaveBeenCalledTimes(1);

    const runId = onRunStart.mock.calls[0][0] as string;
    engine.attachRunToken(runId, 'tok_signed_123');

    // Trigger surface loiter timeouts (first shot uses starting 1-UP + freeze, second ends run)
    stepFrames(engine, Math.ceil((SURFACE_LOITER_LIMIT_SECONDS + 5.0) * 30), 1 / 30);
    expect(engine.getHudSnapshot().phase).toBe('dying');

    engine.skipDeathToGameOver();
    expect(engine.getHudSnapshot().phase).toBe('gameover');
    expect(completed).toHaveLength(1);
    expect(completed[0].id).toBe(runId);
    expect(completed[0].runToken).toBe('tok_signed_123');
    expect(completed[0].causeOfEnd).toBe('tommy_gun');
  });

  it('toggles pause and control modes cleanly', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    expect(engine.getHudSnapshot().phase).toBe('playing');

    engine.togglePause();
    expect(engine.getHudSnapshot().phase).toBe('paused');

    const pausedDuration = engine.getHudSnapshot().durationSeconds;
    stepFrames(engine, 20, 1 / 60);
    expect(engine.getHudSnapshot().durationSeconds).toBe(pausedDuration);

    engine.togglePause();
    expect(engine.getHudSnapshot().phase).toBe('playing');

    const initialMode = engine.getHudSnapshot().controlMode;
    engine.toggleControlMode();
    expect(engine.getHudSnapshot().controlMode).not.toBe(initialMode);
  });

  it('digs downward when pressing down, increasing depth, cleared tiles, and score', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    engine.setControl('down', true);

    stepFrames(engine, 180, 1 / 60);
    const hud = engine.getHudSnapshot();

    expect(hud.depthMeters).toBeGreaterThan(0);
    expect(hud.obstaclesCleared).toBeGreaterThan(0);
    expect(hud.score).toBeGreaterThan(0);
    expect(hud.durationSeconds).toBeGreaterThan(2.5);
  });

  it('rejects triggerFlare when belt is empty and ignores triggerEscape away from a hatch', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    expect(engine.triggerFlare()).toBe(false);
    engine.triggerEscape();
    expect(engine.getHudSnapshot().phase).toBe('playing');
  });

  it('seals the checkpoint escape hatch once the middle buff item is claimed and caps extra lives at 2', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };
    const state = internal.s;
    const midCol = Math.floor(GRID_COLS / 2);
    const farHatchCol = GRID_COLS - 3;
    const row = state.rows[5];
    row[farHatchCol] = { ...createTile('escape_hatch'), checkpointRoom: 200 };
    row[midCol] = { ...createTile('extra_life'), checkpointRoom: 200 };

    // Standing on the far-side hatch initially enables escape
    state.player.x = farHatchCol * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.nearEscapeHatch).toBe(true);

    // Starts with 1 spare life; walking onto center buff item reaches cap (2) and locks escape hatch
    expect(state.extraLives).toBe(STARTING_EXTRA_LIVES);
    state.player.x = midCol * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.extraLives).toBe(MAX_EXTRA_LIVES);
    expect(state.sealedCheckpointRooms.has(200)).toBe(true);
    expect(row[farHatchCol].triggered).toBe(true);
    expect(state.nearEscapeHatch).toBe(false);

    // Returning to the sealed far-side hatch no longer allows escaping
    state.player.x = farHatchCol * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.nearEscapeHatch).toBe(false);
    engine.triggerEscape();
    expect(engine.getHudSnapshot().phase).toBe('playing');

    // Extra lives stay capped at MAX_EXTRA_LIVES (2) and rescue Rick from lethal hits
    const scoreBeforeCapBonus = state.score;
    internal.ops.collectPickup('extra_life', 100, 100, 6, 6, false, 400);
    expect(state.extraLives).toBe(MAX_EXTRA_LIVES);
    expect(state.score).toBe(scoreBeforeCapBonus + 2500);

    internal.ops.finishRun('dynamite', state.player.x, state.player.y);
    expect(state.phase).toBe('playing');
    expect(state.extraLives).toBe(1);
    expect(state.graceInvulnTimer).toBeGreaterThan(1);
    expect(state.lifeLostFreezeTimer).toBeGreaterThan(0.5);
    expect(state.lifeBreakFx?.remainingLives).toBe(1);

    // Hit-stop advances the heart-break effect while freezing run duration, then clears cleanly
    const frozenDuration = state.durationSeconds;
    stepFrames(engine, 12, 1 / 30);
    expect(state.durationSeconds).toBe(frozenDuration);
    expect(state.lifeBreakFx?.timer).toBeGreaterThan(0.2);

    stepFrames(engine, 15, 1 / 30);
    expect(state.lifeLostFreezeTimer).toBe(0);
    expect(state.lifeBreakFx).toBeNull();

    // Mafia Hit Squad catching Rick ends the run immediately even with remaining spare lives or Moonshine grace
    state.graceInvulnTimer = 0;
    state.extraLives = 1;
    state.moonshineTimer = 8;
    state.moonshineGrace = true;
    internal.ops.finishRun('cave_in', state.player.x, state.player.y);
    expect(state.phase).toBe('dying');
    expect(state.extraLives).toBe(1);
  });

  it('grants distinct buff effects for turbo_drill, astral_flask, and flare_pack', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };

    internal.ops.collectPickup('turbo_drill', 120, 120, 4, 4, false, 200);
    expect(internal.s.turboDigTimer).toBeGreaterThanOrEqual(LOOT_ROOM_TURBO_DURATION);
    expect(LOOT_ROOM_TURBO_DURATION).toBe(20);
    expect(internal.s.sharpEdgeTimer).toBeGreaterThanOrEqual(LOOT_ROOM_TURBO_DURATION);

    // Sober Turbo Auger breaks normally unbreakable solids (bedrock, pipes, crypt bricks)
    expect(internal.s.enlightenedActive).toBe(false);
    expect(internal.s.moonshineTimer).toBe(0);
    expect(internal.s.goldRushTimer).toBe(0);
    expect(canDigTile(internal.s, 'boulder')).toBe(true);
    expect(canDigTile(internal.s, 'pipe')).toBe(true);
    expect(canDigTile(internal.s, 'crypt_brick')).toBe(true);
    // Clear directly above so randomly spawned coffins/pickups in row 5 cannot drop into row 6
    internal.s.rows[5][4] = createTile('empty');
    internal.s.rows[5][5] = createTile('empty');
    internal.s.rows[6][4] = createTile('boulder');
    internal.s.rows[6][5] = createTile('pipe');
    swingAtTile(internal.s, internal.ops, 6, 4, 4, false, 0.05);
    swingAtTile(internal.s, internal.ops, 6, 5, 4, false, 0.05);
    expect(internal.s.rows[6][4].type).toBe('empty');
    expect(internal.s.rows[6][5].type).toBe('empty');

    // Sober Equipment Cache fills flares, banks Gold Rush bar at 100%, and equips the drill
    internal.s.sharpEdgeTimer = 0;
    internal.ops.collectPickup('flare_pack', 120, 120, 5, 4, false, 400);
    expect(internal.s.storedFlares).toBe(MAX_STORED_FLARES);
    expect(internal.s.goldRushCharge).toBe(100);
    expect(internal.s.sharpEdgeTimer).toBeGreaterThanOrEqual(SHARP_EDGE_DURATION);
    expect(internal.s.goldRushTimer).toBe(0);

    // Entering Enlightened via Trance Brew triggers the queued full Gold Rush automatically
    internal.ops.collectPickup('astral_flask', 120, 120, 6, 4, false, 600);
    expect(internal.s.enlightenedActive).toBe(true);
    expect(internal.s.moonshineTimer).toBeGreaterThanOrEqual(15);
    expect(internal.s.nauseaTimer).toBeGreaterThanOrEqual(15);
    expect(internal.s.goldRushTimer).toBeGreaterThan(0);
  });

  it('applies the 1.25x final score multiplier only when escaping', () => {
    const completed: RunStats[] = [];
    const engine = new DiggerGameEngine(
      () => {},
      (run) => completed.push(run)
    );
    engine.skipIntroToPlay();
    engine.setControl('down', true);
    stepFrames(engine, 90, 1 / 60);

    const internal = engine as unknown as {
      s: EngineState;
    };
    const preScore = 10_000;
    internal.s.score = preScore;
    internal.s.checkpointsReached = 1;
    internal.s.nearEscapeHatch = true;

    engine.triggerEscape();
    stepFrames(engine, 60, 1 / 60);

    expect(completed).toHaveLength(1);
    expect(completed[0]?.escaped).toBe(true);
    expect(completed[0]?.score).toBe(Math.round((preScore + 500 + 200) * ESCAPE_SCORE_MULTIPLIER));
  });

  it('requires heavier digging for vault_brick and rewards vault_chest with +50% Gold Rush charge and a buff item drop', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };
    const brick = createTile('vault_brick');
    const chest = createTile('vault_chest');
    expect(brick.hp).toBe(VAULT_BRICK_HP);
    expect(brick.hp).toBeGreaterThan(4);

    internal.s.rows[5][9] = createTile('dirt');
    internal.s.rows[6][8] = brick;
    internal.s.rows[6][9] = chest;
    internal.s.fallingPickups = [];
    const scoreBefore = internal.s.score;

    internal.ops.breakTile(6, 9, chest);
    expect(internal.s.rows[6][9].type).toBe('empty');
    expect(internal.s.goldRushCharge).toBe(VAULT_CHEST_GOLD_RUSH_CHARGE);
    expect(internal.s.score).toBeGreaterThanOrEqual(scoreBefore + 1200);

    expect(internal.s.fallingPickups).toHaveLength(1);
    const dropped = internal.s.fallingPickups[0];
    expect(LOOT_ROOM_BUFF_TYPES).toContain(dropped.type);
    expect(dropped.checkpointRoom).toBeUndefined();
    expect(internal.s.sealedCheckpointRooms.size).toBe(0);
  });

  it('inflicts hangover when hitting battery-acid bile_acid while not Enlightened, and ignores it while Enlightened', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };
    const state = internal.s;

    // 1. Hitting bile_acid while normal (not Enlightened) triggers Hangover
    const acidA = createTile('bile_acid');
    state.rows[6][8] = acidA;
    expect(state.hangoverTimer).toBe(0);
    internal.ops.breakTile(6, 8, acidA);
    expect(state.rows[6][8].type).toBe('empty');
    expect(state.hangoverTimer).toBe(HANGOVER_DURATION);

    // 2. While Enlightened, breaking/touching bile_acid does NOT inflict Hangover
    state.hangoverTimer = 0;
    state.moonshineTimer = 10;
    state.nauseaTimer = 10;
    state.enlightenedActive = true;
    const acidB = createTile('bile_acid');
    state.rows[6][9] = acidB;
    internal.ops.breakTile(6, 9, acidB);
    expect(state.hangoverTimer).toBe(0);
  });

  it('spawns station lizard folk as patrolling critters that can be drop-stomped (crumped)', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };
    const state = internal.s;
    state.critters = [];
    state.rows[6][8] = { ...createTile('empty'), decor: 'lizard_scientist' };
    state.rows[6][9] = { ...createTile('empty'), decor: 'lizard_security', decorFlip: true };
    state.rows[7][8] = createTile('station_alloy');
    state.rows[7][9] = createTile('station_alloy');

    populateCrittersForRows(state, 6, 6);
    expect(state.rows[6][8].decor).toBeUndefined();
    expect(state.rows[6][9].decor).toBeUndefined();
    const lizards = state.critters.filter(
      (c) => c.kind === 'lizard_scientist' || c.kind === 'lizard_security'
    );
    expect(lizards).toHaveLength(2);

    // Drop Rick straight onto the Lizard Scientist to crump it
    const target = lizards[0];
    const scoreBefore = state.score;
    state.player.x = target.x - 14;
    state.player.y = target.y - 44;
    state.player.vy = 180;
    state.player.grounded = false;
    updateCritters(state, internal.ops, 1 / 60, true);

    expect(target.squishedTimer).toBeGreaterThan(0);
    expect(state.score).toBeGreaterThanOrEqual(scoreBefore + 60);
  });

  it('triggers lizard folk panic only when facing Rick on the same Y axis with clear line of sight', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as {
      s: EngineState;
      ops: EngineOps;
    };
    const state = internal.s;
    state.critters = [];

    // Clear a flat station hallway on row 6 with solid alloy floor on row 7
    for (let r = 3; r <= 6; r++) {
      for (let c = 2; c <= 12; c++) {
        state.rows[r][c] = createTile('empty');
      }
    }
    for (let c = 2; c <= 12; c++) {
      state.rows[7][c] = createTile('station_alloy');
    }

    state.rows[6][8] = { ...createTile('empty'), decor: 'lizard_scientist' };
    populateCrittersForRows(state, 6, 6);
    const lizard = state.critters.find((c) => c.kind === 'lizard_scientist');
    expect(lizard).toBeDefined();
    if (!lizard) return;

    // 1. Facing away from Rick -> no panic
    lizard.x = 8 * TILE_SIZE + TILE_SIZE * 0.5;
    lizard.y = 7 * TILE_SIZE;
    lizard.dir = 1; // looking right, Rick is to the left
    state.player.x = 5 * TILE_SIZE + 8;
    state.player.y = 6 * TILE_SIZE + 10;
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(lizard.panicTimer ?? 0).toBe(0);

    // 2. Facing toward Rick's X, but on a different Y axis -> no panic
    lizard.x = 8 * TILE_SIZE + TILE_SIZE * 0.5;
    lizard.dir = -1;
    state.player.x = 5 * TILE_SIZE + 8;
    state.player.y = 3 * TILE_SIZE + 10;
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(lizard.panicTimer ?? 0).toBe(0);

    // 3. Same Y axis and facing toward Rick, but blocked by a wall -> no panic
    state.player.y = 6 * TILE_SIZE + 10;
    state.rows[6][6] = createTile('station_alloy');
    lizard.x = 8 * TILE_SIZE + TILE_SIZE * 0.5;
    lizard.dir = -1;
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(lizard.panicTimer ?? 0).toBe(0);

    // 4. Unblock sightline on same Y axis while facing Rick -> panics, flips away, and sprints
    state.rows[6][6] = createTile('empty');
    lizard.x = 8 * TILE_SIZE + TILE_SIZE * 0.5;
    lizard.dir = -1;
    const startX = lizard.x;
    const normalStep = lizard.speed * (1 / 60);
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(lizard.panicTimer).toBeGreaterThan(2);
    expect(lizard.dir).toBe(1);
    expect(lizard.x - startX).toBeGreaterThan(normalStep * 2);
  });

  it('recovers audio and resumes suspended/interrupted AudioContext across pause and resume', () => {
    const makeParam = (initial = 1) => ({
      value: initial,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn((v: number) => {
        paramObj.value = v;
      }),
      setTargetAtTime: vi.fn((v: number) => {
        paramObj.value = v;
      }),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    });
    let paramObj: ReturnType<typeof makeParam>;
    const createGainNode = () => {
      paramObj = makeParam(1);
      const gain = {
        ...paramObj,
      };
      gain.setValueAtTime = vi.fn((v: number) => {
        gain.value = v;
      });
      gain.setTargetAtTime = vi.fn((v: number) => {
        gain.value = v;
      });
      return { gain, connect: vi.fn() };
    };

    const mockCtx = {
      state: 'running' as string,
      currentTime: 10,
      sampleRate: 44100,
      destination: {},
      resume: vi.fn(async () => {
        mockCtx.state = 'running';
      }),
      createGain: vi.fn(() => createGainNode()),
      createOscillator: vi.fn(() => ({
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: vi.fn(),
      })),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: makeParam(-14),
        knee: makeParam(12),
        ratio: makeParam(5),
        attack: makeParam(0.005),
        release: makeParam(0.14),
        connect: vi.fn(),
      })),
      createBuffer: vi.fn(() => ({
        getChannelData: () => new Float32Array(128),
      })),
      createBufferSource: vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
      })),
    };

    interface AudioInternals {
      ctx: unknown;
      masterBus: unknown;
      sfxBus: unknown;
      musicMasterBus: unknown;
      musicBus: { gain: { value: number } } | null;
      choirRig: { master: { gain: { value: number } } } | null;
      musicActive: boolean;
      lastChoirLevel: number;
    }
    const prevInternal = soundFx as unknown as AudioInternals;
    const resetAudioInternals = () => {
      prevInternal.ctx = null;
      prevInternal.masterBus = null;
      prevInternal.sfxBus = null;
      prevInternal.musicMasterBus = null;
      prevInternal.musicBus = null;
      prevInternal.choirRig = null;
      prevInternal.musicActive = false;
      prevInternal.lastChoirLevel = 0;
    };
    resetAudioInternals();

    const winRecord = window as unknown as { AudioContext?: unknown };
    const prevAudioCtx = winRecord.AudioContext;
    winRecord.AudioContext = vi.fn(() => mockCtx);

    try {
      const engine = new DiggerGameEngine(
        () => {},
        () => {}
      );
      engine.skipIntroToPlay();
      const internal = engine as unknown as { s: EngineState };
      internal.s.moonshineTimer = 10;
      internal.s.nauseaTimer = 10;
      internal.s.enlightenedActive = true;
      internal.s.enlightenedChain = 2;

      const getMusicGain = () => (soundFx as unknown as AudioInternals).musicBus?.gain.value ?? 0;
      const getChoirGain = () =>
        (soundFx as unknown as AudioInternals).choirRig?.master.gain.value ?? 0;

      // Playing frame starts music & choir cleanly
      engine.step(1 / 60);
      expect(getMusicGain()).toBeGreaterThan(0.1);
      expect(getChoirGain()).toBeGreaterThan(0.01);

      // Pause fades music & choir down; simulate Safari/browser interrupting context while paused
      engine.togglePause();
      expect(getMusicGain()).toBeLessThan(0.001);
      expect(getChoirGain()).toBeLessThan(0.001);
      mockCtx.state = 'interrupted';

      // Resuming synchronously calls ctx.resume(), and music/choir return once running
      engine.togglePause();
      expect(mockCtx.resume).toHaveBeenCalled();
      mockCtx.currentTime = 12;
      engine.step(1 / 60);
      expect(getMusicGain()).toBeGreaterThan(0.1);
      expect(getChoirGain()).toBeGreaterThan(0.01);
    } finally {
      resetAudioInternals();
      if (prevAudioCtx === undefined) {
        delete winRecord.AudioContext;
      } else {
        winRecord.AudioContext = prevAudioCtx;
      }
    }
  });

  it('spawns Digworms only in 460m+ deep biomes excluding ancient_ruins, flesh_abyss, and alien_station', () => {
    expect(isDigwormEligibleStratum('topsoil', 20)).toBe(false);
    expect(isDigwormEligibleStratum('bedrock', 420)).toBe(false);
    expect(isDigwormEligibleStratum('ancient_ruins', 460)).toBe(false);
    expect(isDigwormEligibleStratum('hollow_earth', 680)).toBe(true);
    expect(isDigwormEligibleStratum('infernal_core', 890)).toBe(true);
    expect(isDigwormEligibleStratum('flesh_abyss', 1090)).toBe(false);
    expect(isDigwormEligibleStratum('alien_station', 1290)).toBe(false);

    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState };
    const state = internal.s;
    state.digworms = [];

    // Mock stratum lookup to test row spawning deterministically
    const spy = vi.spyOn(state.generator, 'getStratumForDepth');
    spy.mockImplementation((depth: number) => (depth >= 460 ? 'alien_station' : 'bedrock'));
    const nextRows = state.generator.generateRows(state.rows.length, 490, false);
    state.rows.push(...nextRows);
    populateDigwormsForRows(state, 460, 485);
    expect(state.digworms).toHaveLength(0);

    spy.mockImplementation((depth: number) => (depth >= 460 ? 'ancient_ruins' : 'bedrock'));
    for (let c = 3; c <= GRID_COLS - 4; c++) {
      state.rows[475][c] = createTile('ruin_stone');
    }
    populateDigwormsForRows(state, 470, 480);
    expect(state.digworms).toHaveLength(0);

    spy.mockImplementation((depth: number) => (depth >= 460 ? 'flesh_abyss' : 'bedrock'));
    for (let c = 3; c <= GRID_COLS - 4; c++) {
      state.rows[475][c] = createTile('flesh_mass');
    }
    populateDigwormsForRows(state, 470, 480);
    expect(state.digworms).toHaveLength(0);

    spy.mockImplementation((depth: number) => (depth >= 460 ? 'infernal_core' : 'bedrock'));
    for (let c = 3; c <= GRID_COLS - 4; c++) {
      state.rows[475][c] = createTile('hellstone');
    }
    populateDigwormsForRows(state, 470, 480);
    expect(state.digworms.length).toBeGreaterThan(0);
    spy.mockRestore();
  });

  it('Digworm digs toward nearby Rick, costs 1 HP, and dies to TNT, Bore Bomb, and Enlightened drill', () => {
    const completedRuns: RunStats[] = [];
    const engine = new DiggerGameEngine(
      () => {},
      (run) => {
        completedRuns.push(run);
      }
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;

    // 1. Place a Digworm nearby inside hellstone -> detects Rick & carves toward him
    state.digworms = [];
    state.extraLives = 1;
    state.rows[6][8] = createTile('hellstone');
    state.rows[6][7] = createTile('hellstone');
    const worm = createDigworm(8 * TILE_SIZE + 26, 6 * TILE_SIZE + 26, Math.PI);
    state.digworms.push(worm);

    state.player.x = 5 * TILE_SIZE + 10;
    state.player.y = 6 * TILE_SIZE + 10;
    updateDigworms(state, internal.ops, 0.1);
    expect(worm.alerted).toBe(true);
    expect(worm.x).toBeLessThan(8 * TILE_SIZE + 26);

    // 2. Hitting Rick costs 1 HP (1 -> 0) and triggers grace rescue, then 2nd hit ends run as digworm
    worm.x = state.player.x + 14;
    worm.y = state.player.y + 18;
    updateDigworms(state, internal.ops, 1 / 60);
    expect(state.extraLives).toBe(0);
    expect(state.phase).toBe('playing');

    state.graceInvulnTimer = 0;
    state.lifeLostFreezeTimer = 0;
    worm.x = state.player.x + 14;
    worm.y = state.player.y + 18;
    updateDigworms(state, internal.ops, 1 / 60);
    expect(state.phase).toBe('dying');
    internal.ops.completeDeathToGameOver();
    expect(completedRuns[0]?.causeOfEnd).toBe('digworm');

    // 3. Enlightened drilling kills the worm without hurting Rick
    engine.skipIntroToPlay();
    const s2 = internal.s;
    s2.digworms = [createDigworm(s2.player.x + 36, s2.player.y + 20, Math.PI)];
    s2.moonshineTimer = 10;
    s2.nauseaTimer = 10;
    s2.enlightenedActive = true;
    const scoreBeforeDrill = s2.score;
    carveBrushAt(s2, internal.ops, s2.player.x + 34, s2.player.y + 20, 35, 2, false, 0.1);
    expect(s2.digworms).toHaveLength(0);
    expect(s2.score).toBeGreaterThan(scoreBeforeDrill);

    // 4. TNT and Bore Bomb detonator kill Digworms
    s2.digworms = [createDigworm(10 * TILE_SIZE + 26, 8 * TILE_SIZE + 26, 0)];
    detonateDynamite(s2, internal.ops, 8, 9, 0);
    expect(s2.digworms).toHaveLength(0);

    s2.digworms = [createDigworm(9 * TILE_SIZE + 26, 12 * TILE_SIZE + 26, 0)];
    detonateBoreBomb(s2, internal.ops, 9, 9, false, 0, 1, 0);
    expect(s2.digworms).toHaveLength(0);
  });

  it('Lizard Security alerts on sight, fires plasma shot after wind-up, and costs 1 HP', () => {
    const completedRuns: RunStats[] = [];
    const engine = new DiggerGameEngine(
      () => {},
      (run) => {
        completedRuns.push(run);
      }
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;
    state.critters = [];
    state.lizardProjectiles = [];
    state.extraLives = 1;

    // Clear an open station corridor on row 6 with solid alloy floor on row 7
    for (let r = 4; r <= 6; r++) {
      for (let c = 3; c <= 12; c++) {
        state.rows[r][c] = createTile('empty');
      }
    }
    for (let c = 3; c <= 12; c++) {
      state.rows[7][c] = createTile('station_alloy');
    }

    state.rows[6][10] = { ...createTile('empty'), decor: 'lizard_security', decorFlip: true };
    populateCrittersForRows(state, 6, 6);
    const guard = state.critters.find((c) => c.kind === 'lizard_security');
    expect(guard).toBeDefined();
    if (!guard) return;

    state.player.x = 6 * TILE_SIZE + 8;
    state.player.y = 6 * TILE_SIZE + 12;
    state.player.grounded = true;
    state.player.vy = 0;

    // First frame: guard spots Rick and becomes alerted
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(guard.alertTimer).toBeGreaterThan(0);
    expect(state.lizardProjectiles).toHaveLength(0);

    // Advance past wind-up so guard fires plasma bolt
    for (let step = 0; step < 60; step++) {
      updateCritters(state, internal.ops, 1 / 60, false);
    }
    expect(state.lizardProjectiles.length).toBeGreaterThan(0);

    // Step until projectile hits Rick -> costs 1 HP (1 -> 0)
    for (let step = 0; step < 60 && state.extraLives === 1; step++) {
      updateCritters(state, internal.ops, 1 / 60, false);
    }
    expect(state.extraLives).toBe(0);
    expect(state.phase).toBe('playing');

    // Second shot at 0 extra lives ends the run with lizard_shot
    state.graceInvulnTimer = 0;
    state.lifeLostFreezeTimer = 0;
    state.lizardProjectiles.push({
      x: state.player.x + 14,
      y: state.player.y + 18,
      vx: 100,
      vy: 0,
      life: 1,
    });
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(state.phase).toBe('dying');
    internal.ops.completeDeathToGameOver();
    expect(completedRuns[0]?.causeOfEnd).toBe('lizard_shot');
  });

  it('flares target the nearest nearby worm or gangsters and blind all worms and security lizards', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;

    state.mobAlerted = true;
    state.collapseY = 2 * TILE_SIZE;
    state.spotlightX = 8 * TILE_SIZE;
    state.player.x = 8 * TILE_SIZE;
    state.player.y = 14 * TILE_SIZE;
    state.extraLives = 1;

    // 1. With an alerted nearby worm, launchFlare targets the nearest worm
    const nearWorm = createDigworm(10 * TILE_SIZE, 14 * TILE_SIZE, Math.PI);
    nearWorm.alerted = true;
    const farWorm = createDigworm(14 * TILE_SIZE, 28 * TILE_SIZE, Math.PI);
    state.digworms = [nearWorm, farWorm];

    launchFlare(state, state.player.x + 14, state.player.y + 8);
    expect(state.activeFlares).toHaveLength(1);
    expect(state.activeFlares[0].targetWorm).toBe(nearWorm);

    // Clear hallway with an alerted Lizard Security guard nearby and another guard many floors below
    for (let r = 12; r <= 14; r++) {
      for (let c = 6; c <= 12; c++) {
        state.rows[r][c] = createTile('empty');
      }
    }
    for (let c = 6; c <= 12; c++) {
      state.rows[15][c] = createTile('station_alloy');
    }
    state.critters = [
      {
        x: 11 * TILE_SIZE,
        y: 15 * TILE_SIZE,
        vx: 0,
        vy: 0,
        dir: -1,
        kind: 'lizard_security',
        speed: 40,
        phase: 0,
        squishColor: '#22c55e',
        alertTimer: 0.5,
        alertMaxTimer: 0.85,
        aimAngle: Math.PI,
      },
      {
        x: 11 * TILE_SIZE,
        y: 28 * TILE_SIZE,
        vx: 0,
        vy: 0,
        dir: -1,
        kind: 'lizard_security',
        speed: 40,
        phase: 0,
        squishColor: '#22c55e',
      },
    ];

    // 2. Detonating flare blinds nearby worms & security lizards around Rick, leaving far-away ones unblinded
    detonateFlareAtLight(state, internal.ops, nearWorm.x, nearWorm.y);
    expect(state.flareBlindTimer).toBeGreaterThan(0);
    expect(nearWorm.blindTimer).toBeGreaterThan(0);
    expect(farWorm.blindTimer).toBe(0);
    expect(nearWorm.alerted).toBe(false);
    expect(state.critters[0].blindTimer).toBeGreaterThan(0);
    expect(state.critters[0].alertTimer).toBeUndefined();
    expect(state.critters[1].blindTimer).toBeUndefined();

    // Newly populated guards below during an active flare do NOT spawn pre-blinded
    state.rows[29][8] = { ...createTile('empty'), decor: 'lizard_security' };
    state.rows[30][8] = createTile('station_alloy');
    populateCrittersForRows(state, 29, 29);
    const lowerGuard = state.critters.find((c) => Math.abs(c.y - 30 * TILE_SIZE) < 4);
    expect(lowerGuard?.blindTimer).toBeUndefined();

    // 3. Blinded worm does not damage Rick and blinded guard does not re-alert/shoot
    nearWorm.x = state.player.x + 14;
    nearWorm.y = state.player.y + 18;
    updateDigworms(state, internal.ops, 1 / 60);
    expect(state.extraLives).toBe(1);
    expect(nearWorm.alerted).toBe(false);

    updateCritters(state, internal.ops, 1 / 60, false);
    expect(state.critters[0].alertTimer).toBeUndefined();

    // 4. With no nearby worms, flare travels up to the gangsters instead
    state.digworms = [];
    state.activeFlares = [];
    launchFlare(state, state.player.x + 14, state.player.y + 8);
    expect(state.activeFlares[0].targetWorm).toBeUndefined();
  });

  it('blinding the rappelling hit squad with a flare freezes them in place instead of making them disappear', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;

    state.mobAlerted = true;
    state.cameraY = 6 * TILE_SIZE;
    state.player.x = 12 * TILE_SIZE;
    state.player.y = 14 * TILE_SIZE;
    const squadY = 10 * TILE_SIZE;
    const squadX = 8 * TILE_SIZE;
    state.collapseY = squadY;
    state.spotlightX = squadX;

    detonateFlareAtLight(state, internal.ops, squadX, squadY);
    expect(state.flareBlindTimer).toBeGreaterThan(0);
    // Squad does not get teleported off-screen above cameraY
    expect(state.collapseY).toBe(squadY);

    // While blinded, squad stays frozen in place (neither descending nor tracking horizontally)
    updatePressure(state, internal.ops, 0.5);
    expect(state.collapseY).toBe(squadY);
    expect(state.spotlightX).toBe(squadX);

    // Even if Rick jumps slightly above the frozen pursuit line while blinded, they don't execute him
    state.player.y = squadY - 2;
    updatePressure(state, internal.ops, 0.1);
    expect(state.phase).toBe('playing');

    // Once the blind timer expires, the hit squad resumes descending
    state.player.y = 14 * TILE_SIZE;
    state.flareBlindTimer = 0;
    updatePressure(state, internal.ops, 0.5);
    expect(state.collapseY).toBeGreaterThan(squadY);
  });

  it('Digworm death scatters head, jaws, and segment gibs across the screen before fading out', () => {
    const engine = new DiggerGameEngine(
      () => {},
      () => {}
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;
    state.creatureGibs = [];

    // Clear an open chamber so gibs fly unimpeded
    for (let r = 6; r <= 11; r++) {
      for (let c = 4; c <= 14; c++) {
        state.rows[r][c] = createTile('empty');
      }
    }
    state.digworms = [createDigworm(9 * TILE_SIZE, 8 * TILE_SIZE, 0)];
    detonateDynamite(state, internal.ops, 8, 9, 0);
    expect(state.digworms).toHaveLength(0);

    // 1 head + 2 jaws + 10 segments = 13 gib pieces
    expect(state.creatureGibs).toHaveLength(13);
    expect(state.creatureGibs.some((g) => g.kind === 'head')).toBe(true);
    expect(state.creatureGibs.filter((g) => g.kind === 'jaw')).toHaveLength(2);
    expect(state.creatureGibs.filter((g) => g.kind === 'segment')).toHaveLength(10);

    const startPositions = state.creatureGibs.map((g) => ({ x: g.x, y: g.y, rot: g.rot }));
    for (let i = 0; i < 3; i++) {
      updateEffects(state, internal.ops, 0.05);
    }
    const displacements = state.creatureGibs.map((g, idx) =>
      Math.hypot(g.x - startPositions[idx].x, g.y - startPositions[idx].y)
    );
    expect(Math.max(...displacements)).toBeGreaterThan(10);
    expect(displacements.filter((d) => d > 2).length).toBeGreaterThanOrEqual(10);

    // Advance past max lifetime so gibs disappear cleanly
    for (let i = 0; i < 45; i++) {
      updateEffects(state, internal.ops, 0.05);
    }
    expect(state.creatureGibs).toHaveLength(0);
  });

  it('Clockwork Spider spawns in open ancient_ruins, hisses before shocking for 1 HP, avoids stunlock, and dies normally', () => {
    const completedRuns: RunStats[] = [];
    const engine = new DiggerGameEngine(
      () => {},
      (run) => {
        completedRuns.push(run);
      }
    );
    engine.skipIntroToPlay();
    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;

    // 1. Spawns in open ancient_ruins floor spans
    const spy = vi.spyOn(state.generator, 'getStratumForDepth').mockReturnValue('ancient_ruins');
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    state.critters = [];
    for (let c = 4; c <= 10; c++) {
      state.rows[10][c] = createTile('empty');
      state.rows[11][c] = createTile('ruin_stone');
    }
    populateCrittersForRows(state, 10, 10);
    const spider = state.critters.find((c) => c.kind === 'clockwork_spider');
    expect(spider).toBeDefined();
    spy.mockRestore();
    randSpy.mockRestore();
    if (!spider) return;

    // 2. Proximity triggers hiss wind-up, then shock costs 1 HP and sets shockTimer + graceInvulnTimer
    state.extraLives = 1;
    state.player.x = spider.x - 36;
    state.player.y = spider.y - 36;
    state.player.grounded = true;
    state.player.vy = 0;

    updateCritters(state, internal.ops, 1 / 60, false);
    expect(spider.alertTimer).toBeGreaterThan(0);

    for (let i = 0; i < 50 && state.extraLives === 1; i++) {
      updateCritters(state, internal.ops, 1 / 60, false);
    }
    expect(state.extraLives).toBe(0);
    expect(state.phase).toBe('playing');
    expect(state.shockTimer).toBeGreaterThan(0);
    expect(state.graceInvulnTimer).toBeGreaterThan(0);

    // 3. Anti-stunlock: even after spider shotCooldown ends, it will NOT re-arm while Rick is still recovering
    spider.shotCooldown = 0;
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(spider.alertTimer).toBeUndefined();

    // 4. After recovery, poking the spider with a sober shovel shocks Rick immediately (ending run at 0 lives)
    state.shockTimer = 0;
    state.graceInvulnTimer = 0;
    state.lifeLostFreezeTimer = 0;
    carveBrushAt(state, internal.ops, spider.x, spider.y - 12, 35, 2, false, 0.1);
    expect(state.phase).toBe('dying');
    internal.ops.completeDeathToGameOver();
    expect(completedRuns[0]?.causeOfEnd).toBe('spider_shock');

    // 5. Dies normally to drop-stomp, TNT, Bore Bomb, and Enlightened drill
    engine.skipIntroToPlay();
    const s2 = internal.s;
    const makeSpider = (x: number, y: number): Critter => ({
      x,
      y,
      vx: 0,
      vy: 0,
      dir: 1 as const,
      kind: 'clockwork_spider' as const,
      speed: 52,
      phase: 0,
      squishColor: '#d97706',
    });

    const spStomp = makeSpider(8 * TILE_SIZE, 8 * TILE_SIZE);
    s2.critters = [spStomp];
    s2.player.x = spStomp.x - 14;
    s2.player.y = spStomp.y - 40;
    s2.player.vy = 180;
    s2.player.grounded = false;
    updateCritters(s2, internal.ops, 1 / 60, true);
    expect(spStomp.squishedTimer).toBeGreaterThan(0);

    const spTnt = makeSpider(9 * TILE_SIZE + 26, 9 * TILE_SIZE + 26);
    s2.critters = [spTnt];
    detonateDynamite(s2, internal.ops, 9, 9, 0);
    expect(spTnt.squishedTimer).toBeGreaterThan(0);

    const spBore = makeSpider(9 * TILE_SIZE + 26, 12 * TILE_SIZE + 26);
    s2.critters = [spBore];
    detonateBoreBomb(s2, internal.ops, 9, 9, false, 0, 1, 0);
    expect(spBore.squishedTimer).toBeGreaterThan(0);

    const spDrill = makeSpider(s2.player.x + 30, s2.player.y + 18);
    s2.critters = [spDrill];
    s2.moonshineTimer = 10;
    s2.nauseaTimer = 10;
    s2.enlightenedActive = true;
    carveBrushAt(s2, internal.ops, s2.player.x + 30, s2.player.y + 18, 35, 2, false, 0.1);
    expect(spDrill.squishedTimer).toBeGreaterThan(0);
  });

  it('spawns Bile Spiders on flesh_abyss walls, crawls at 185 px/s, lunges & explodes with TNT blast + gas cloud, blinds by flares, and dies to TNT/Bore/Enlightened', () => {
    const completedRuns: RunStats[] = [];
    const engine = new DiggerGameEngine(
      () => {},
      (run) => completedRuns.push(run)
    );
    engine.skipIntroToPlay();

    const internal = engine as unknown as { s: EngineState; ops: EngineOps };
    const state = internal.s;

    // 1. Spawns on solid flesh_mass walls in flesh_abyss
    const stratumSpy = vi.spyOn(state.generator, 'getStratumForDepth').mockReturnValue('flesh_abyss');
    for (let r = 6; r <= 30; r++) {
      for (let c = 1; c < GRID_COLS - 1; c++) {
        state.rows[r][c] = createTile('flesh_mass');
      }
    }
    const rngSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    state.critters = [];
    populateCrittersForRows(state, 6, 29);
    rngSpy.mockRestore();
    stratumSpy.mockRestore();
    const spawnedSpider = state.critters.find((c) => c.kind === 'bile_spider');
    expect(spawnedSpider).toBeDefined();
    expect(spawnedSpider?.speed).toBe(BILE_SPIDER_CHASE_SPEED);

    // 2. Crawls toward Rick along solid meat wall at 160 px/s (and halts momentarily before exploding when hit by Flare)
    const makeBileSpider = (x: number, y: number): Critter => ({
      x,
      y,
      vx: 0,
      vy: 0,
      dir: -1,
      kind: 'bile_spider',
      speed: BILE_SPIDER_CHASE_SPEED,
      phase: 0,
      squishColor: '#eab308',
      aimAngle: Math.PI,
    });

    state.player.x = 6 * TILE_SIZE + 12;
    state.player.y = 8 * TILE_SIZE + 8;
    const crawler = makeBileSpider(11 * TILE_SIZE + 26, 8 * TILE_SIZE + 26);
    state.critters = [crawler];
    const startX = crawler.x;
    updateCritters(state, internal.ops, 0.25, false);
    expect(crawler.wallAlerted).toBe(true);
    expect(BILE_SPIDER_CHASE_SPEED).toBe(160);
    expect(crawler.x).toBeLessThan(startX - 35); // ~40px at 160 px/s over 0.25s

    // Flare clears lunge state and arms a momentary 1.05s halt-and-hiss fuse before exploding safely away from Rick
    crawler.lungeWindupTimer = 0.2;
    state.tntBlasts = [];
    state.gasClouds = [];
    state.creatureGibs = [];
    state.extraLives = 1;
    detonateFlareAtLight(state, internal.ops, crawler.x, crawler.y);
    expect(crawler.blindTimer).toBeGreaterThan(0);
    expect(crawler.wallAlerted).toBe(false);
    expect(crawler.lungeWindupTimer).toBeUndefined();
    expect(crawler.fuseTimer).toBeCloseTo(TNT_FUSE_DURATION, 2);
    expect(crawler.fuseFromFlare).toBe(true);

    const haltedX = crawler.x;
    const haltedY = crawler.y;
    updateCritters(state, internal.ops, 0.4, false);
    expect(crawler.x).toBe(haltedX);
    expect(crawler.y).toBe(haltedY);
    expect(state.critters).toHaveLength(1);

    updateCritters(state, internal.ops, TNT_FUSE_DURATION, false);
    expect(state.critters).toHaveLength(0);
    expect(state.tntBlasts.length).toBeGreaterThan(0);
    expect(state.gasClouds).toHaveLength(1);
    expect(state.creatureGibs.some((g) => g.kind === 'bile_sac')).toBe(true);
    expect(state.extraLives).toBe(1);

    // 3. Lunge/contact arms a 1.05s TNT-style hiss fuse (does not insta-explode), then ruptures for 1 HP, TNT crater, gibs, gas cloud + Hangover + Tar blindness
    state.extraLives = 1;
    state.moonshineTimer = 0;
    state.moonshineGrace = false;
    state.hangoverTimer = 0;
    state.tarBlindTimer = 0;
    state.gasClouds = [];
    state.creatureGibs = [];

    const lunger = makeBileSpider(state.player.x + 68, state.player.y + 18);
    lunger.wallAlerted = true;
    state.critters = [lunger];
    // Step until lunge reaches Rick -> arms TNT-length fuse without exploding right away
    for (let step = 0; step < 30 && lunger.fuseTimer === undefined; step++) {
      updateCritters(state, internal.ops, 1 / 30, false);
    }
    expect(lunger.fuseTimer).toBeCloseTo(TNT_FUSE_DURATION, 2);
    expect(state.critters).toHaveLength(1);
    expect(state.extraLives).toBe(1);

    // Step across the 1.05s fuse countdown until it detonates
    for (let step = 0; step < 40 && state.critters.length > 0; step++) {
      updateCritters(state, internal.ops, 1 / 30, false);
    }
    expect(state.critters).toHaveLength(0);
    expect(state.extraLives).toBe(0);
    expect(state.hangoverTimer).toBeGreaterThanOrEqual(HANGOVER_DURATION);
    expect(state.tarBlindTimer).toBeGreaterThanOrEqual(TAR_BLIND_DURATION);
    expect(state.tntBlasts.length).toBeGreaterThan(0);
    expect(state.gasClouds).toHaveLength(1);
    expect(state.creatureGibs.some((g) => g.kind === 'bile_sac')).toBe(true);
    expect(state.creatureGibs.some((g) => g.kind === 'bile_eye')).toBe(true);
    expect(state.creatureGibs.some((g) => g.kind === 'bile_leg')).toBe(true);

    // Cloud lingers temporarily and inflicts Hangover + Tar blindness while active, then dissipates
    state.hangoverTimer = 0;
    state.tarBlindTimer = 0;
    state.acidSplashCooldown = 0;
    updateEffects(state, internal.ops, 0.2);
    expect(state.hangoverTimer).toBeGreaterThan(0);
    expect(state.tarBlindTimer).toBeGreaterThan(0);
    updateEffects(state, internal.ops, 3.2);
    expect(state.gasClouds).toHaveLength(0);

    // Second rupture at 0 extraLives hisses for 1.05s, then ends the run with 'bile_spider'
    state.graceInvulnTimer = 0;
    state.lifeLostFreezeTimer = 0;
    const finisher = makeBileSpider(state.player.x + 14, state.player.y + 18);
    state.critters = [finisher];
    updateCritters(state, internal.ops, 1 / 60, false);
    expect(finisher.fuseTimer).toBeCloseTo(TNT_FUSE_DURATION, 2);
    expect(state.phase).toBe('playing');
    updateCritters(state, internal.ops, TNT_FUSE_DURATION + 0.05, false);
    expect(state.phase).toBe('dying');
    internal.ops.completeDeathToGameOver();
    expect(completedRuns[0]?.causeOfEnd).toBe('bile_spider');

    // 4. Dies to TNT, Bore Bomb, and Enlightened drill (sac explodes cleanly while Enlightened protects Rick)
    engine.skipIntroToPlay();
    const s2 = internal.s;
    const spTnt = makeBileSpider(12 * TILE_SIZE + 26, 12 * TILE_SIZE + 26);
    s2.critters = [spTnt];
    s2.gasClouds = [];
    detonateDynamite(s2, internal.ops, 12, 12, 0);
    expect(s2.critters).toHaveLength(0);
    expect(s2.gasClouds.length).toBeGreaterThan(0);

    const spBore = makeBileSpider(12 * TILE_SIZE + 26, 15 * TILE_SIZE + 26);
    s2.critters = [spBore];
    s2.gasClouds = [];
    detonateBoreBomb(s2, internal.ops, 12, 12, false, 0, 1, 0);
    expect(s2.critters).toHaveLength(0);
    expect(s2.gasClouds.length).toBeGreaterThan(0);

    const spDrill = makeBileSpider(s2.player.x + 30, s2.player.y + 18);
    s2.critters = [spDrill];
    s2.hangoverTimer = 0;
    s2.tarBlindTimer = 0;
    s2.moonshineTimer = 10;
    s2.nauseaTimer = 10;
    s2.enlightenedActive = true;
    carveBrushAt(s2, internal.ops, s2.player.x + 30, s2.player.y + 18, 35, 2, false, 0.1);
    expect(s2.critters).toHaveLength(0);
    expect(s2.hangoverTimer).toBe(0);
    expect(s2.tarBlindTimer).toBe(0);
  });
});
