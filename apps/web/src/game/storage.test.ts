import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearGuestProfile,
  loadControlMode,
  loadGuestProfile,
  saveControlMode,
  saveGuestRun,
} from './storage';
import type { RunStats } from './types';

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

describe('Guest storage', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockStorage() },
      configurable: true,
    });
    clearGuestProfile();
  });

  it('tracks personal bests, escapes, and latest claimable run', () => {
    const run1: RunStats = {
      id: 'run-1',
      depthMeters: 85,
      durationSeconds: 31.2,
      obstaclesCleared: 42,
      coffinsSmashed: 3,
      score: 1450,
      maxCombo: 4,
      escaped: false,
      checkpointsReached: 0,
      causeOfEnd: 'cave_in',
      playedAt: '2026-11-30T12:00:00Z',
    };

    const run2: RunStats = {
      id: 'run-2',
      depthMeters: 150,
      durationSeconds: 54.5,
      obstaclesCleared: 88,
      coffinsSmashed: 7,
      score: 4100,
      maxCombo: 6,
      escaped: true,
      checkpointsReached: 1,
      causeOfEnd: 'escaped',
      playedAt: '2026-11-30T12:05:00Z',
    };

    saveGuestRun(run1);
    const profile = saveGuestRun(run2);

    expect(profile.bestDepth).toBe(150);
    expect(profile.bestScore).toBe(4100);
    expect(profile.totalRuns).toBe(2);
    expect(profile.totalEscapes).toBe(1);
    expect(profile.recentRuns[0].id).toBe('run-2');
    expect(profile.latestClaimableRun?.id).toBe('run-2');
    expect(loadGuestProfile().totalRuns).toBe(2);
  });

  it('defaults control mode to mouse_keyboard and persists keyboard-only selection', () => {
    expect(loadControlMode()).toBe('mouse_keyboard');

    saveControlMode('keyboard');
    expect(loadControlMode()).toBe('keyboard');

    saveControlMode('mouse_keyboard');
    expect(loadControlMode()).toBe('mouse_keyboard');
  });
});
