import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiRequestError,
  buildAuthHeaders,
  fetchLeaderboard,
  loadClaimedRunIds,
  loadDevSession,
  markRunClaimed,
  saveDevSession,
  sendFriendRequest,
} from './apiClient';

function makeLocalStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('apiClient session & HTTP helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const storage = makeLocalStorageMock();
    vi.stubGlobal('window', { localStorage: storage });
  });

  it('persists and clears local dev sessions and claimed run IDs', () => {
    expect(loadDevSession()).toBeNull();
    saveDevSession({ userId: 'rick', displayName: 'Digger Rick' });
    expect(loadDevSession()).toEqual({ userId: 'rick', displayName: 'Digger Rick' });
    expect(buildAuthHeaders(loadDevSession())).toEqual({
      'X-Dev-User': 'rick',
      'X-Dev-Name': 'Digger Rick',
    });

    markRunClaimed('run-42');
    expect(loadClaimedRunIds().has('run-42')).toBe(true);

    saveDevSession(null);
    expect(loadDevSession()).toBeNull();
  });

  it('builds leaderboard query strings and parses structured API errors', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{ rank: 1, runId: 'r1', score: 5000 }]),
    });
    vi.stubGlobal('fetch', fetchMock);

    const rows = await fetchLeaderboard('daily', { dateTag: '2026-12-06', limit: 10 });
    expect(rows).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/leaderboard?scope=daily&dateTag=2026-12-06&limit=10'),
      expect.objectContaining({ method: 'GET' })
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () =>
        JSON.stringify({ code: 'NOT_FRIENDS', error: 'Must be accepted friends' }),
    });

    await expect(
      sendFriendRequest('RICK-0001', { userId: 'alice', displayName: 'Alice' })
    ).rejects.toMatchObject({
      name: 'Error',
      status: 403,
      code: 'NOT_FRIENDS',
    } satisfies Partial<ApiRequestError>);
  });
});
