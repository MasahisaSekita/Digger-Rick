import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiggerGameEngine } from './engine';
import { checkTileOverlaps } from './engine/hazards';
import type { EngineOps, EngineState } from './engine/state';
import { ESCAPE_SCORE_MULTIPLIER, SURFACE_LOITER_LIMIT_SECONDS, TILE_SIZE } from './constants';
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

  it('seals the checkpoint escape hatch once the chamber item is claimed', () => {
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
    const row = state.rows[5];
    row[6] = { ...createTile('escape_hatch'), checkpointRoom: 200 };
    row[24] = { ...createTile('moonshine'), checkpointRoom: 200 };

    // Standing on the hatch initially enables escape
    state.player.x = 6 * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.nearEscapeHatch).toBe(true);

    // Walking onto the chamber item claims it and locks that room's escape hatch
    state.player.x = 24 * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.sealedCheckpointRooms.has(200)).toBe(true);
    expect(row[6].triggered).toBe(true);
    expect(state.nearEscapeHatch).toBe(false);

    // Returning to the sealed hatch no longer allows escaping
    state.player.x = 6 * TILE_SIZE + 8;
    state.player.y = 5 * TILE_SIZE + 8;
    checkTileOverlaps(state, internal.ops);
    expect(state.nearEscapeHatch).toBe(false);
    engine.triggerEscape();
    expect(engine.getHudSnapshot().phase).toBe('playing');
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
});
