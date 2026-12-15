import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiRequestError,
  buildAuthHeaders,
  fetchLeaderboard,
  fetchMyRuns,
  loadClaimedRunIds,
  loadDevSession,
  loginAccount,
  markRunClaimed,
  saveDevSession,
  sendFriendRequest,
  signupAccount,
  startRunSession,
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

  it('persists and clears bearer auth sessions, drops legacy tokenless sessions, and saves claimed run IDs', () => {
    expect(loadDevSession()).toBeNull();
    saveDevSession({
      token: 'hdr.payload.sig',
      userId: 'usr_1',
      handle: 'rick',
      displayName: 'Digger Rick',
    });
    expect(loadDevSession()).toEqual({
      token: 'hdr.payload.sig',
      userId: 'usr_1',
      handle: 'rick',
      displayName: 'Digger Rick',
    });
    expect(buildAuthHeaders(loadDevSession())).toEqual({
      Authorization: 'Bearer hdr.payload.sig',
    });

    // Legacy tokenless local dev payloads should not stay logged in
    window.localStorage.setItem(
      'digger_rick_auth_v1',
      JSON.stringify({ userId: 'rick', displayName: 'Rick' })
    );
    expect(loadDevSession()).toBeNull();

    markRunClaimed('run-42');
    expect(loadClaimedRunIds().has('run-42')).toBe(true);

    saveDevSession(null);
    expect(loadDevSession()).toBeNull();
  });

  it('builds auth signup/login requests, leaderboard queries, and parses structured API errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        text: async () =>
          JSON.stringify({
            token: 't.1.s',
            userId: 'usr_2',
            handle: 'rick',
            displayName: 'Rick',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            token: 't.2.s',
            userId: 'usr_2',
            handle: 'rick',
            displayName: 'Rick',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify([{ rank: 1, runId: 'r1', score: 5000 }]),
      });
    vi.stubGlobal('fetch', fetchMock);

    const signedUp = await signupAccount({
      username: 'rick',
      displayName: 'Rick',
      password: '123',
      confirmPassword: '123',
    });
    expect(signedUp.token).toBe('t.1.s');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/auth/signup'),
      expect.objectContaining({ method: 'POST' })
    );

    const loggedIn = await loginAccount({ username: 'rick', password: '123' });
    expect(loggedIn.token).toBe('t.2.s');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/auth/login'),
      expect.objectContaining({ method: 'POST' })
    );

    const rows = await fetchLeaderboard('daily', { dateTag: '2026-12-06', limit: 10 });
    expect(rows).toHaveLength(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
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
      sendFriendRequest('RICK-0001', { token: 'tok', userId: 'alice', displayName: 'Alice' })
    ).rejects.toMatchObject({
      name: 'Error',
      status: 403,
      code: 'NOT_FRIENDS',
    } satisfies Partial<ApiRequestError>);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          runId: 'run_12345678',
          runToken: 'hdr.run.sig',
          issuedAt: '2026-12-06T00:00:00Z',
        }),
    });
    const started = await startRunSession('run_12345678', {
      token: 'tok',
      userId: 'alice',
      displayName: 'Alice',
    });
    expect(started.runToken).toBe('hdr.run.sig');
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining('/runs/start'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('fetches paginated run history with limit, cursor, and bearer auth header', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            items: [{ runId: 'r-12', depthMeters: 150 }],
            nextCursor: '20',
            hasMore: true,
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            items: [{ runId: 'r-1', depthMeters: 80 }],
            nextCursor: null,
            hasMore: false,
          }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const session = { token: 'tok.123', userId: 'usr_1', displayName: 'Rick' };
    const page1 = await fetchMyRuns(session, { limit: 20 });
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('20');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/me/runs?limit=20'),
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer tok.123' }),
      })
    );

    const page2 = await fetchMyRuns(session, { limit: 20, cursor: page1.nextCursor });
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/me/runs?limit=20&cursor=20'),
      expect.objectContaining({ method: 'GET' })
    );
  });
});
