import type { ControlMode, GuestProfile, RunStats } from './types';

const STORAGE_KEY = 'digger_rick_guest_v1';
const CONTROL_MODE_KEY = 'digger_rick_control_mode_v1';
const MAX_RECENT_RUNS = 8;

const DEFAULT_PROFILE: GuestProfile = {
  bestDepth: 0,
  bestScore: 0,
  totalRuns: 0,
  totalEscapes: 0,
  recentRuns: [],
  latestClaimableRun: null,
};

export function loadGuestProfile(): GuestProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<GuestProfile>;
    return {
      bestDepth: typeof parsed.bestDepth === 'number' ? parsed.bestDepth : 0,
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      totalEscapes: typeof parsed.totalEscapes === 'number' ? parsed.totalEscapes : 0,
      recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, MAX_RECENT_RUNS) : [],
      latestClaimableRun: parsed.latestClaimableRun ?? null,
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveGuestRun(run: RunStats): GuestProfile {
  const profile = loadGuestProfile();
  const updated: GuestProfile = {
    bestDepth: Math.max(profile.bestDepth, run.depthMeters),
    bestScore: Math.max(profile.bestScore, run.score),
    totalRuns: profile.totalRuns + 1,
    totalEscapes: profile.totalEscapes + (run.escaped ? 1 : 0),
    recentRuns: [run, ...profile.recentRuns].slice(0, MAX_RECENT_RUNS),
    latestClaimableRun: run,
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }

  return updated;
}

export function clearGuestProfile(): GuestProfile {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return { ...DEFAULT_PROFILE };
}

export function loadControlMode(): ControlMode {
  try {
    const raw = window.localStorage.getItem(CONTROL_MODE_KEY);
    if (raw === 'keyboard' || raw === 'mouse_keyboard') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'mouse_keyboard';
}

export function saveControlMode(mode: ControlMode): void {
  try {
    window.localStorage.setItem(CONTROL_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}
