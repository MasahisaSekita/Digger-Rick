import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEATH_CAUSE_META,
  clearGuestProfile,
  cloudStatsToRecordProfile,
  formatPlaytestSummary,
  loadAudioSettings,
  loadControlMode,
  loadGuestProfile,
  saveAudioSettings,
  saveControlMode,
  saveGuestRun,
  toLocalDateTag,
} from './storage';
import type { PlayerStatsResponse } from './apiClient';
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
      longestEnlightenedSeconds: 14.6,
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
      longestEnlightenedSeconds: 9.2,
      causeOfEnd: 'escaped',
      playedAt: '2026-11-30T12:05:00Z',
    };

    saveGuestRun(run1);
    const profile = saveGuestRun(run2);

    expect(profile.bestDepth).toBe(150);
    expect(profile.bestScore).toBe(4100);
    expect(profile.bestEnlightenedSeconds).toBe(14.6);
    expect(profile.totalRuns).toBe(2);
    expect(profile.totalEscapes).toBe(1);
    expect(profile.causeCounts.cave_in).toBe(1);
    expect(profile.causeCounts.escaped).toBe(1);
    expect(profile.depthByCause.cave_in).toBe(85);
    expect(profile.recentRuns[0].id).toBe('run-2');
    expect(profile.latestClaimableRun?.id).toBe('run-2');
    expect(loadGuestProfile().totalRuns).toBe(2);
  });

  it('tallies lifetime death causes beyond the 8-run history limit and formats playtest stats', () => {
    for (let i = 0; i < 10; i++) {
      saveGuestRun({
        id: `tnt-${i}`,
        depthMeters: 100 + i * 10,
        durationSeconds: 30,
        obstaclesCleared: 40,
        coffinsSmashed: 2,
        score: 1000,
        maxCombo: 3,
        escaped: false,
        checkpointsReached: 0,
        causeOfEnd: i < 8 ? 'dynamite' : 'spotlight',
        playedAt: '2026-12-01T10:00:00Z',
      });
    }

    const profile = loadGuestProfile();
    expect(profile.totalRuns).toBe(10);
    expect(profile.recentRuns).toHaveLength(8);
    expect(profile.causeCounts.dynamite).toBe(8);
    expect(profile.causeCounts.spotlight).toBe(2);
    expect(profile.causeCounts.cave_in).toBe(0);
    // Depths 100..150 are clay_mains (6 runs), depths 160..190 are crypts (4 runs)
    expect(profile.deathsByZone.clay_mains).toBe(6);
    expect(profile.deathsByZone.crypts).toBe(4);
    expect(profile.deathLog).toHaveLength(10);
    expect(profile.deathLog[0]).toMatchObject({
      depthMeters: 190,
      cause: 'spotlight',
      stratum: 'crypts',
    });

    const summary = formatPlaytestSummary(profile);
    expect(summary).toContain('10 runs');
    expect(summary).toContain('TNT Blast: 8 (80%, avg 135m)');
    expect(summary).toContain('Spotlight: 2 (20%, avg 185m)');
    expect(summary).toContain('Clay & Mains (60–159m): 6 (60%)');
    expect(summary).toContain('Forgotten Crypts (160–299m): 4 (40%)');
    expect(summary).toContain('190m Spotlight');

    const deepRun = saveGuestRun({
      id: 'deep-1',
      depthMeters: 920,
      durationSeconds: 180,
      obstaclesCleared: 600,
      coffinsSmashed: 18,
      score: 42000,
      maxCombo: 8,
      escaped: false,
      checkpointsReached: 4,
      endStratum: 'hollow_earth',
      causeOfEnd: 'dynamite',
      playedAt: '2026-12-01T12:00:00Z',
    });
    expect(deepRun.deathsByZone.hollow_earth).toBe(1);
  });

  it('backfills causeCounts, deathsByZone, and deathLog from recentRuns for legacy guest saves', () => {
    window.localStorage.setItem(
      'digger_rick_guest_v1',
      JSON.stringify({
        bestDepth: 120,
        bestScore: 2200,
        totalRuns: 2,
        totalEscapes: 0,
        recentRuns: [
          {
            id: 'old-1',
            depthMeters: 120,
            durationSeconds: 40,
            obstaclesCleared: 50,
            coffinsSmashed: 4,
            score: 2200,
            maxCombo: 4,
            escaped: false,
            checkpointsReached: 0,
            causeOfEnd: 'dynamite',
            playedAt: '2026-11-30T10:00:00Z',
          },
          {
            id: 'old-2',
            depthMeters: 70,
            durationSeconds: 20,
            obstaclesCleared: 25,
            coffinsSmashed: 1,
            score: 800,
            maxCombo: 2,
            escaped: false,
            checkpointsReached: 0,
            causeOfEnd: 'steam_pipe',
            playedAt: '2026-11-30T09:00:00Z',
          },
        ],
        latestClaimableRun: null,
      })
    );

    const migrated = loadGuestProfile();
    expect(migrated.causeCounts.dynamite).toBe(1);
    expect(migrated.causeCounts.steam_pipe).toBe(1);
    expect(migrated.depthByCause.dynamite).toBe(120);
    expect(migrated.depthByCause.steam_pipe).toBe(70);
    expect(migrated.deathsByZone.clay_mains).toBe(2);
    expect(migrated.deathLog).toHaveLength(2);
    expect(migrated.deathLog[0].depthMeters).toBe(120);
  });

  it('stores detailed breakdown tags on deathLog entries and filters summary by dateTag', () => {
    const day1Date = '2026-12-01';
    const day2Date = '2026-12-03';
    saveGuestRun({
      id: 'd1',
      depthMeters: 350,
      durationSeconds: 74.2,
      obstaclesCleared: 110,
      coffinsSmashed: 4,
      score: 4800,
      maxCombo: 5,
      escaped: false,
      checkpointsReached: 1,
      longestGoldRushSeconds: 11.4,
      longestEnlightenedSeconds: 15.2,
      soberSeconds: 41.6,
      endStratum: 'bedrock',
      causeOfEnd: 'dynamite',
      playedAt: '2026-12-01T14:20:00Z',
      dateTag: day1Date,
    });
    saveGuestRun({
      id: 'd2',
      depthMeters: 620,
      durationSeconds: 95.0,
      obstaclesCleared: 200,
      coffinsSmashed: 8,
      score: 9600,
      maxCombo: 6,
      escaped: false,
      checkpointsReached: 2,
      longestGoldRushSeconds: 13.8,
      longestEnlightenedSeconds: 22.1,
      soberSeconds: 50.5,
      endStratum: 'infernal_core',
      causeOfEnd: 'falling_rubble',
      playedAt: '2026-12-03T18:45:00Z',
    });

    const profile = loadGuestProfile();
    expect(profile.deathLog).toHaveLength(2);
    expect(profile.deathLog[0]).toMatchObject({
      depthMeters: 620,
      cause: 'falling_rubble',
      stratum: 'infernal_core',
      dateTag: toLocalDateTag('2026-12-03T18:45:00Z'),
      durationSeconds: 95.0,
      longestGoldRushSeconds: 13.8,
      longestEnlightenedSeconds: 22.1,
      soberSeconds: 50.5,
    });
    expect(profile.deathLog[1].dateTag).toBe(day1Date);

    const day1Summary = formatPlaytestSummary(profile, day1Date);
    expect(day1Summary).toContain(`Date: ${day1Date}`);
    expect(day1Summary).toContain('Deaths by Cause (1):');
    expect(day1Summary).toContain('TNT Blast: 1 (100%, avg 350m)');
    expect(day1Summary).toContain('Falling Gravel: 0 (0%)');
    expect(day1Summary).toContain('Deep Bedrock (300–459m): 1 (100%)');
    expect(day1Summary).not.toContain(`Date: ${day2Date}`);
  });

  it('defaults control mode to keyboard and persists mouse_keyboard selection', () => {
    expect(loadControlMode()).toBe('keyboard');

    saveControlMode('mouse_keyboard');
    expect(loadControlMode()).toBe('mouse_keyboard');

    saveControlMode('keyboard');
    expect(loadControlMode()).toBe('keyboard');
  });

  it('defaults audio settings and persists clamped mix preferences', () => {
    expect(loadAudioSettings()).toEqual({
      muted: false,
      masterVolume: 1,
      musicVolume: 0.85,
      sfxVolume: 1,
    });

    saveAudioSettings({
      muted: true,
      masterVolume: 0.65,
      musicVolume: 1.4,
      sfxVolume: -0.25,
    });

    expect(loadAudioSettings()).toEqual({
      muted: true,
      masterVolume: 0.65,
      musicVolume: 1,
      sfxVolume: 0,
    });
  });

  it('maps cloud PlayerStatsResponse into a full Record profile with death log', () => {
    const stats: PlayerStatsResponse = {
      userId: 'usr_1',
      handle: 'rick',
      displayName: 'Digger Rick',
      friendCode: 'RICK-AA11',
      bestDepth: 482,
      bestScore: 489_124,
      bestEnlightenedSeconds: 41.3,
      totalRuns: 2,
      totalEscapes: 1,
      causeCounts: {
        dynamite: 1,
        tar_fire: 0,
        spotlight: 0,
        tommy_gun: 0,
        cave_in: 0,
        steam_pipe: 0,
        falling_rubble: 0,
        digworm: 0,
        lizard_shot: 0,
        spider_shock: 0,
        bile_spider: 0,
        escaped: 1,
      },
      depthByCause: {
        dynamite: 482,
        tar_fire: 0,
        spotlight: 0,
        tommy_gun: 0,
        cave_in: 0,
        steam_pipe: 0,
        falling_rubble: 0,
        digworm: 0,
        lizard_shot: 0,
        spider_shock: 0,
        bile_spider: 0,
        escaped: 210,
      },
      deathsByZone: {
        topsoil: 0,
        clay_mains: 0,
        crypts: 0,
        ancient_ruins: 0,
        bedrock: 1,
        infernal_core: 0,
        hollow_earth: 0,
        flesh_abyss: 0,
        alien_station: 0,
      },
      recentRuns: [
        {
          runId: 'run-2',
          userId: 'usr_1',
          displayName: 'Digger Rick',
          handle: 'rick',
          depthMeters: 482,
          durationSeconds: 110.4,
          obstaclesCleared: 1083,
          coffinsSmashed: 78,
          score: 489_124,
          maxCombo: 12,
          escaped: false,
          checkpointsReached: 2,
          longestEnlightenedSeconds: 41.3,
          longestGoldRushSeconds: 15.0,
          soberSeconds: 45.0,
          endStratum: 'bedrock',
          causeOfEnd: 'dynamite',
          playedAt: '2026-12-06T12:00:00.000Z',
          dateTag: '2026-12-06',
          claimedFromGuest: false,
        },
        {
          runId: 'run-1',
          userId: 'usr_1',
          displayName: 'Digger Rick',
          handle: 'rick',
          depthMeters: 210,
          durationSeconds: 45.0,
          obstaclesCleared: 90,
          coffinsSmashed: 4,
          score: 12_000,
          maxCombo: 5,
          escaped: true,
          checkpointsReached: 1,
          longestEnlightenedSeconds: 6.0,
          longestGoldRushSeconds: 5.0,
          soberSeconds: 30.0,
          endStratum: 'crypts',
          causeOfEnd: 'escaped',
          playedAt: '2026-12-06T11:30:00.000Z',
          dateTag: '2026-12-06',
          claimedFromGuest: true,
        },
      ],
    };

    const record = cloudStatsToRecordProfile(stats);
    expect(record.bestDepth).toBe(482);
    expect(record.bestScore).toBe(489_124);
    expect(record.totalRuns).toBe(2);
    expect(record.totalEscapes).toBe(1);
    expect(record.deathLog).toHaveLength(1);
    expect(record.deathLog[0].cause).toBe('dynamite');
    expect(record.recentRuns).toHaveLength(2);
  });

  it('tracks digworm and lizard_shot death causes in profile stats and DEATH_CAUSE_META', () => {
    saveGuestRun({
      id: 'run-worm',
      depthMeters: 520,
      durationSeconds: 70,
      obstaclesCleared: 45,
      coffinsSmashed: 2,
      score: 4800,
      maxCombo: 4,
      escaped: false,
      checkpointsReached: 2,
      endStratum: 'infernal_core',
      causeOfEnd: 'digworm',
      playedAt: '2026-12-14T08:00:00.000Z',
    });
    saveGuestRun({
      id: 'run-lizard',
      depthMeters: 690,
      durationSeconds: 95,
      obstaclesCleared: 60,
      coffinsSmashed: 3,
      score: 7200,
      maxCombo: 5,
      escaped: false,
      checkpointsReached: 3,
      endStratum: 'alien_station',
      causeOfEnd: 'lizard_shot',
      playedAt: '2026-12-14T08:10:00.000Z',
    });

    const profile = loadGuestProfile();
    expect(profile.causeCounts.digworm).toBe(1);
    expect(profile.depthByCause.digworm).toBe(520);
    expect(profile.causeCounts.lizard_shot).toBe(1);
    expect(profile.depthByCause.lizard_shot).toBe(690);
    expect(profile.deathLog.map((d) => d.cause)).toEqual(['lizard_shot', 'digworm']);
    expect(DEATH_CAUSE_META.some((m) => m.cause === 'digworm')).toBe(true);
    expect(DEATH_CAUSE_META.some((m) => m.cause === 'lizard_shot')).toBe(true);
    expect(DEATH_CAUSE_META.some((m) => m.cause === 'spider_shock')).toBe(true);
    expect(DEATH_CAUSE_META.some((m) => m.cause === 'bile_spider')).toBe(true);
  });
});
