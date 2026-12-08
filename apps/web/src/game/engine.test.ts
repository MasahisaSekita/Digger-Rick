import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiggerGameEngine } from './engine';
import { populateCrittersForRows, updateCritters } from './engine/critters';
import { checkTileOverlaps } from './engine/hazards';
import type { EngineOps, EngineState } from './engine/state';
import {
  ESCAPE_SCORE_MULTIPLIER,
  GRID_COLS,
  HANGOVER_DURATION,
  LOOT_ROOM_BUFF_TYPES,
  MAX_EXTRA_LIVES,
  MAX_STORED_FLARES,
  SHARP_EDGE_DURATION,
  SURFACE_LOITER_LIMIT_SECONDS,
  TILE_SIZE,
  VAULT_BRICK_HP,
  VAULT_CHEST_GOLD_RUSH_CHARGE,
} from './constants';
import { soundFx } from './audio';
import { createTile } from './generator';
import { clearGuestProfile } from './storage';
import type { HudSnapshot, RunStats } from './types';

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
    expect(onRunStart).toHaveBeenCalledTimes(1);

    const runId = onRunStart.mock.calls[0][0] as string;
    engine.attachRunToken(runId, 'tok_signed_123');

    // Trigger surface loiter timeout to end run cleanly
    stepFrames(engine, Math.ceil((SURFACE_LOITER_LIMIT_SECONDS + 0.5) * 30), 1 / 30);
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

    // Walking onto the center buff item claims 1-UP and locks that room's escape hatch
    state.player.x = midCol * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.extraLives).toBe(1);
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

    // Extra lives cap at MAX_EXTRA_LIVES (2) and rescue Rick from lethal hits
    internal.ops.collectPickup('extra_life', 100, 100, 6, 6, false, 400);
    internal.ops.collectPickup('extra_life', 100, 100, 7, 6, false, 600);
    expect(state.extraLives).toBe(MAX_EXTRA_LIVES);

    internal.ops.finishRun('dynamite', state.player.x, state.player.y);
    expect(state.phase).toBe('playing');
    expect(state.extraLives).toBe(1);
    expect(state.graceInvulnTimer).toBeGreaterThan(1);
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
    expect(internal.s.turboDigTimer).toBeGreaterThanOrEqual(18);
    expect(internal.s.sharpEdgeTimer).toBeGreaterThanOrEqual(18);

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
});
