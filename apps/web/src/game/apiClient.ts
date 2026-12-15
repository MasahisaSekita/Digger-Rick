import type { CauseOfEnd, RunStats, StratumId } from './types';

const AUTH_STORAGE_KEY = 'digger_rick_auth_v1';
const CLAIMED_RUNS_KEY = 'digger_rick_claimed_runs_v1';

const ENV_API_BASE_URL = (
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
  ''
).trim();
const IS_DEV_MODE =
  typeof import.meta !== 'undefined' &&
  (Boolean(import.meta.env?.DEV) || import.meta.env?.MODE === 'test');

export const IS_API_CONFIGURED = Boolean(ENV_API_BASE_URL) || IS_DEV_MODE;

export const API_BASE_URL = (
  ENV_API_BASE_URL || (IS_DEV_MODE ? 'http://localhost:8080' : '')
).replace(/\/+$/, '');

export interface AuthSession {
  token: string;
  userId: string;
  handle?: string;
  displayName: string;
}

export type DevAuthSession = AuthSession;

export interface ApiRunRecord {
  runId: string;
  userId: string;
  displayName: string;
  handle: string;
  depthMeters: number;
  durationSeconds: number;
  obstaclesCleared: number;
  coffinsSmashed: number;
  score: number;
  maxCombo: number;
  escaped: boolean;
  checkpointsReached: number;
  longestEnlightenedSeconds: number;
  longestGoldRushSeconds: number;
  soberSeconds: number;
  endStratum: StratumId;
  causeOfEnd: CauseOfEnd;
  playedAt: string;
  dateTag: string;
  claimedFromGuest: boolean;
}

export interface PlayerStatsResponse {
  userId: string;
  handle: string;
  displayName: string;
  friendCode: string;
  bestDepth: number;
  bestScore: number;
  bestEnlightenedSeconds: number;
  totalRuns: number;
  totalEscapes: number;
  causeCounts: Record<CauseOfEnd, number>;
  depthByCause: Record<CauseOfEnd, number>;
  deathsByZone: Record<StratumId, number>;
  recentRuns: ApiRunRecord[];
}

export interface RunHistoryPageResponse {
  items: ApiRunRecord[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  runId: string;
  userId: string;
  handle: string;
  displayName: string;
  depthMeters: number;
  score: number;
  durationSeconds: number;
  escaped: boolean;
  causeOfEnd: CauseOfEnd;
  endStratum: StratumId;
  longestEnlightenedSeconds: number;
  dateTag: string;
  playedAt: string;
}

export interface FriendSummary {
  userId: string;
  handle: string;
  displayName: string;
  friendCode: string;
  bestDepth: number;
  bestScore: number;
  bestEnlightenedSeconds: number;
  totalRuns: number;
  totalEscapes: number;
  friendsSince: string;
}

export interface FriendRequestView {
  requestId: string;
  peerUserId: string;
  peerHandle: string;
  peerDisplayName: string;
  peerFriendCode: string;
  createdAt: string;
}

export interface FriendsOverviewResponse {
  myUserId: string;
  myHandle: string;
  myDisplayName: string;
  myFriendCode: string;
  friends: FriendSummary[];
  incomingRequests: FriendRequestView[];
  outgoingRequests: FriendRequestView[];
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly reasons?: string[];

  constructor(status: number, code: string, message: string, reasons?: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.reasons = reasons;
  }
}

export function loadDevSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.trim() &&
      typeof parsed.userId === 'string' &&
      parsed.userId.trim()
    ) {
      return {
        token: parsed.token.trim(),
        userId: parsed.userId.trim(),
        handle:
          typeof parsed.handle === 'string' && parsed.handle.trim()
            ? parsed.handle.trim()
            : undefined,
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim()
            : parsed.userId.trim(),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveDevSession(session: AuthSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage write errors
  }
}

export function loadClaimedRunIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(CLAIMED_RUNS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markRunClaimed(runId: string): void {
  try {
    const set = loadClaimedRunIds();
    set.add(runId);
    const trimmed = Array.from(set).slice(-30);
    window.localStorage.setItem(CLAIMED_RUNS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

export function buildAuthHeaders(session?: AuthSession | null): Record<string, string> {
  if (!session?.token) return {};
  return {
    Authorization: `Bearer ${session.token}`,
  };
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    session?: DevAuthSession | null;
  } = {}
): Promise<T> {
  if (!IS_API_CONFIGURED || !API_BASE_URL) {
    throw new ApiRequestError(
      0,
      'API_NOT_CONFIGURED',
      'Online API is not connected for this deployment'
    );
  }

  const headers: Record<string, string> = {
    ...buildAuthHeaders(options.session),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let json: Record<string, unknown> | undefined;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // Non-JSON response
    }
  }

  if (!res.ok) {
    const code = typeof json?.code === 'string' ? json.code : `HTTP_${res.status}`;
    const msg =
      typeof json?.error === 'string'
        ? json.error
        : text || `Request failed with status ${res.status}`;
    const reasons = Array.isArray(json?.reasons)
      ? json.reasons.filter((r): r is string => typeof r === 'string')
      : undefined;
    throw new ApiRequestError(res.status, code, msg, reasons);
  }

  return (json as T) ?? (undefined as T);
}

export async function checkApiHealth(): Promise<{ status: string; version?: string; profile?: string }> {
  return apiRequest('/health');
}

export async function signupAccount(payload: {
  username: string;
  displayName?: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthSession> {
  return apiRequest('/auth/signup', {
    method: 'POST',
    body: payload,
  });
}

export async function loginAccount(payload: {
  username: string;
  password: string;
}): Promise<AuthSession> {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: payload,
  });
}

export async function startRunSession(
  runId: string,
  session?: AuthSession | null
): Promise<{ runId: string; runToken: string; issuedAt: string }> {
  return apiRequest('/runs/start', {
    method: 'POST',
    body: { runId },
    session,
  });
}

export async function submitRunToApi(
  run: RunStats,
  session?: DevAuthSession | null
): Promise<ApiRunRecord> {
  return apiRequest('/runs', {
    method: 'POST',
    body: run,
    session,
  });
}

export async function fetchLeaderboard(
  scope: 'global' | 'daily' | 'friends',
  options: { dateTag?: string; limit?: number; session?: DevAuthSession | null } = {}
): Promise<LeaderboardEntry[]> {
  const params = new URLSearchParams({ scope });
  if (options.dateTag) params.set('dateTag', options.dateTag);
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  return apiRequest(`/leaderboard?${params.toString()}`, { session: options.session });
}

export async function fetchMyStats(session: DevAuthSession): Promise<PlayerStatsResponse> {
  return apiRequest('/me/stats', { session });
}

export async function fetchMyRuns(
  session: DevAuthSession,
  options: { limit?: number; cursor?: string | null } = {}
): Promise<RunHistoryPageResponse> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  const qs = params.toString();
  return apiRequest(`/me/runs${qs ? `?${qs}` : ''}`, { session });
}

export async function updateMyProfile(
  payload: { handle?: string; displayName?: string },
  session: DevAuthSession
): Promise<PlayerStatsResponse> {
  return apiRequest('/me/profile', {
    method: 'PUT',
    body: payload,
    session,
  });
}

export async function claimGuestRun(
  run: RunStats,
  session: DevAuthSession
): Promise<PlayerStatsResponse> {
  return apiRequest('/me/claim-guest', {
    method: 'POST',
    body: run,
    session,
  });
}

export async function fetchFriendsOverview(
  session: DevAuthSession
): Promise<FriendsOverviewResponse> {
  return apiRequest('/friends', { session });
}

export async function sendFriendRequest(
  target: string,
  session: DevAuthSession
): Promise<unknown> {
  return apiRequest('/friends/requests', {
    method: 'POST',
    body: { target },
    session,
  });
}

export async function acceptFriendRequest(
  requestId: string,
  session: DevAuthSession
): Promise<unknown> {
  return apiRequest(`/friends/requests/${encodeURIComponent(requestId)}/accept`, {
    method: 'POST',
    session,
  });
}

export async function declineFriendRequest(
  requestId: string,
  session: DevAuthSession
): Promise<void> {
  return apiRequest(`/friends/requests/${encodeURIComponent(requestId)}/decline`, {
    method: 'POST',
    session,
  });
}

export async function removeFriend(
  friendUserId: string,
  session: DevAuthSession
): Promise<void> {
  return apiRequest(`/friends/${encodeURIComponent(friendUserId)}`, {
    method: 'DELETE',
    session,
  });
}

export async function fetchFriendStats(
  friendUserId: string,
  session: DevAuthSession
): Promise<PlayerStatsResponse> {
  return apiRequest(`/friends/${encodeURIComponent(friendUserId)}/stats`, { session });
}
