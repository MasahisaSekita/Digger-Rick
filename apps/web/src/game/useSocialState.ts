import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiRequestError,
  IS_API_CONFIGURED,
  acceptFriendRequest,
  checkApiHealth,
  claimGuestRun,
  declineFriendRequest,
  fetchFriendStats,
  fetchFriendsOverview,
  fetchLeaderboard,
  fetchMyRuns,
  fetchMyStats,
  loadClaimedRunIds,
  loginAccount,
  markRunClaimed,
  removeFriend,
  sendFriendRequest,
  signupAccount,
  updateMyProfile,
  type ApiRunRecord,
  type DevAuthSession,
  type FriendsOverviewResponse,
  type LeaderboardEntry,
  type PlayerStatsResponse,
} from './apiClient';
import type { RunStats } from './types';

export type LeaderboardScope = 'global' | 'daily' | 'friends';

export function useSocialState(
  session: DevAuthSession | null,
  onSessionChange: (next: DevAuthSession | null) => void,
  latestClaimableRun: RunStats | null,
  syncVersion: number,
  guestRecentRuns: RunStats[] = [],
  inFlightSubmitIds: string[] = []
) {
  const [apiOnline, setApiOnline] = useState<boolean | null>(IS_API_CONFIGURED ? null : false);
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myStats, setMyStats] = useState<PlayerStatsResponse | null>(null);
  const [extraCloudRuns, setExtraCloudRuns] = useState<ApiRunRecord[]>([]);
  const [runsCursor, setRunsCursor] = useState<string | null>(null);
  const [runsExhausted, setRunsExhausted] = useState(false);
  const [loadingMoreRuns, setLoadingMoreRuns] = useState(false);
  const [friendsData, setFriendsData] = useState<FriendsOverviewResponse | null>(null);
  const [selectedFriendStats, setSelectedFriendStats] = useState<PlayerStatsResponse | null>(null);
  const [claimedIds, setClaimedIds] = useState<Set<string>>(() => loadClaimedRunIds());
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);
  const authInFlightRef = useRef(false);
  const profileInFlightRef = useRef(false);
  const socialActionInFlightRef = useRef(false);
  const loadMoreRunsInFlightRef = useRef(false);
  const autoClaimingRef = useRef(false);
  const attemptedAutoClaimIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const candidateGuestRuns = useMemo(() => {
    const byId = new Map<string, RunStats>();
    // Oldest-first so cloud recentRuns end up in chronological order
    for (let i = guestRecentRuns.length - 1; i >= 0; i -= 1) {
      const r = guestRecentRuns[i];
      if (r?.id) byId.set(r.id, r);
    }
    if (latestClaimableRun?.id) {
      byId.set(latestClaimableRun.id, latestClaimableRun);
    }
    return Array.from(byId.values());
  }, [guestRecentRuns, latestClaimableRun]);

  const effectiveScope: LeaderboardScope = scope === 'friends' && !session ? 'global' : scope;

  const refreshAll = useCallback(async () => {
    if (!IS_API_CONFIGURED) {
      setApiOnline(false);
      return;
    }

    try {
      await checkApiHealth();
      setApiOnline(true);
    } catch {
      setApiOnline(false);
      return;
    }

    try {
      const rows = await fetchLeaderboard(effectiveScope, {
        limit: 20,
        session: effectiveScope === 'friends' ? session : null,
      });
      setLeaderboard(rows);
    } catch {
      setLeaderboard([]);
    }

    if (!session) {
      setMyStats(null);
      setFriendsData(null);
      setSelectedFriendStats(null);
      return;
    }

    try {
      const [stats, friends] = await Promise.all([
        fetchMyStats(session),
        fetchFriendsOverview(session),
      ]);
      setMyStats(stats);
      setFriendsData(friends);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 401) {
          onSessionChange(null);
          setStatusMsg({ text: 'Session expired — please sign in again.', isError: true });
          return;
        }
        setStatusMsg({ text: err.message, isError: true });
      }
    }
  }, [effectiveScope, onSessionChange, session]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll, syncVersion]);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const syncPendingRunsForSession = useCallback(
    async (targetSession: DevAuthSession): Promise<number> => {
      if (autoClaimingRef.current) return 0;

      const freshClaimed = loadClaimedRunIds();
      const pending = candidateGuestRuns.filter(
        (r) =>
          !freshClaimed.has(r.id) &&
          !inFlightSubmitIds.includes(r.id) &&
          !attemptedAutoClaimIdsRef.current.has(r.id) &&
          Boolean(r.runToken)
      );
      if (pending.length === 0) return 0;

      autoClaimingRef.current = true;
      let claimedCount = 0;
      let latestStats: PlayerStatsResponse | null = null;

      try {
        for (const run of pending) {
          attemptedAutoClaimIdsRef.current.add(run.id);
          try {
            latestStats = await claimGuestRun(run, targetSession);
            markRunClaimed(run.id);
            claimedCount += 1;
          } catch (err) {
            if (err instanceof ApiRequestError) {
              if (err.status === 409) {
                markRunClaimed(run.id);
              } else if (err.status === 401) {
                onSessionChange(null);
                break;
              }
            }
          }
        }

        if (mountedRef.current) {
          setClaimedIds(loadClaimedRunIds());
          if (latestStats) {
            setMyStats(latestStats);
          }
        }
      } finally {
        autoClaimingRef.current = false;
      }

      return claimedCount;
    },
    [candidateGuestRuns, inFlightSubmitIds, onSessionChange]
  );

  // Automatically save any remaining unclaimed local guest runs while signed in
  useEffect(() => {
    if (!session || apiOnline !== true) return;
    void syncPendingRunsForSession(session).then((claimedCount) => {
      if (mountedRef.current && claimedCount > 0) {
        setStatusMsg({
          text:
            claimedCount === 1
              ? 'Saved your guest run & stats to your account!'
              : `Saved ${claimedCount} guest runs & stats to your account!`,
        });
        void refreshAll();
      }
    });
  }, [apiOnline, refreshAll, session, syncPendingRunsForSession]);

  const runAuthSubmission = useCallback(
    async (
      execute: () => Promise<DevAuthSession>,
      buildSuccessText: (nextSession: DevAuthSession, savedRuns: number) => string,
      fallbackError: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (authInFlightRef.current) {
        return { ok: false };
      }
      authInFlightRef.current = true;
      setBusy(true);
      try {
        const nextSession = await execute();
        const savedRuns = await syncPendingRunsForSession(nextSession);
        onSessionChange(nextSession);
        setStatusMsg({ text: buildSuccessText(nextSession, savedRuns) });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : fallbackError;
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      } finally {
        authInFlightRef.current = false;
        if (mountedRef.current) {
          setBusy(false);
        }
      }
    },
    [onSessionChange, syncPendingRunsForSession]
  );

  const signUp = useCallback(
    async (
      usernameRaw: string,
      displayNameRaw: string,
      password: string,
      confirmPassword: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (authInFlightRef.current) return { ok: false };
      const username = usernameRaw.trim();
      if (!/^[a-zA-Z0-9_-]{2,24}$/.test(username)) {
        const msg = 'Username must be 2-24 chars (letters, numbers, _ or -).';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }
      if (!password || password.trim().length === 0) {
        const msg = 'Password must not be empty.';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }
      if (password !== confirmPassword) {
        const msg = 'Passwords do not match.';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }

      return runAuthSubmission(
        () =>
          signupAccount({
            username,
            displayName: displayNameRaw.trim() || undefined,
            password,
            confirmPassword,
          }),
        (created, savedRuns) =>
          savedRuns > 0
            ? `Account created & saved ${savedRuns} guest ${savedRuns === 1 ? 'run' : 'runs'}!`
            : `Account created! Welcome, ${created.displayName}.`,
        'Sign up failed'
      );
    },
    [runAuthSubmission]
  );

  const signIn = useCallback(
    async (
      usernameRaw: string,
      password: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (authInFlightRef.current) return { ok: false };
      const username = usernameRaw.trim();
      if (!username) {
        const msg = 'Username is required.';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }
      if (!password || password.trim().length === 0) {
        const msg = 'Password must not be empty.';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }

      return runAuthSubmission(
        () => loginAccount({ username, password }),
        (nextSession, savedRuns) =>
          savedRuns > 0
            ? `Signed in & saved ${savedRuns} guest ${savedRuns === 1 ? 'run' : 'runs'}!`
            : `Signed in as ${nextSession.displayName}.`,
        'Sign in failed'
      );
    },
    [runAuthSubmission]
  );

  const signOut = useCallback(() => {
    onSessionChange(null);
    setSelectedFriendStats(null);
    setStatusMsg({ text: 'Switched back to Guest mode.' });
  }, [onSessionChange]);

  const saveProfile = useCallback(
    async (handle: string, displayName: string): Promise<{ ok: boolean; error?: string }> => {
      if (!session || profileInFlightRef.current) return { ok: false };
      const cleanHandle = handle.trim();
      const cleanDisplayName = displayName.trim();
      if (!cleanHandle && !cleanDisplayName) {
        const msg = 'Enter a handle or display name.';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      }
      profileInFlightRef.current = true;
      setBusy(true);
      try {
        const updated = await updateMyProfile(
          {
            handle: cleanHandle || undefined,
            displayName: cleanDisplayName || undefined,
          },
          session
        );
        setMyStats(updated);
        onSessionChange({
          token: session.token,
          userId: session.userId,
          handle: updated.handle,
          displayName: updated.displayName,
        });
        setStatusMsg({ text: `Updated profile (@${updated.handle}).` });
        await refreshAll();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update profile';
        setStatusMsg({ text: msg, isError: true });
        return { ok: false, error: msg };
      } finally {
        profileInFlightRef.current = false;
        setBusy(false);
      }
    },
    [onSessionChange, refreshAll, session]
  );

  const inviteFriend = useCallback(
    async (target: string) => {
      if (!session || !target.trim() || socialActionInFlightRef.current) return false;
      socialActionInFlightRef.current = true;
      setBusy(true);
      try {
        await sendFriendRequest(target.trim(), session);
        setStatusMsg({ text: 'Friend request sent!' });
        await refreshAll();
        return true;
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Could not send request',
          isError: true,
        });
        return false;
      } finally {
        socialActionInFlightRef.current = false;
        setBusy(false);
      }
    },
    [refreshAll, session]
  );

  const acceptInvite = useCallback(
    async (requestId: string, label: string) => {
      if (!session || socialActionInFlightRef.current) return;
      socialActionInFlightRef.current = true;
      setBusy(true);
      try {
        await acceptFriendRequest(requestId, session);
        setStatusMsg({ text: `Added ${label}!` });
        await refreshAll();
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Could not accept request',
          isError: true,
        });
      } finally {
        socialActionInFlightRef.current = false;
        setBusy(false);
      }
    },
    [refreshAll, session]
  );

  const declineInvite = useCallback(
    async (requestId: string, message: string) => {
      if (!session || socialActionInFlightRef.current) return;
      socialActionInFlightRef.current = true;
      setBusy(true);
      try {
        await declineFriendRequest(requestId, session);
        setStatusMsg({ text: message });
        await refreshAll();
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Action failed',
          isError: true,
        });
      } finally {
        socialActionInFlightRef.current = false;
        setBusy(false);
      }
    },
    [refreshAll, session]
  );

  const unfriend = useCallback(
    async (friendUserId: string, label: string) => {
      if (!session || socialActionInFlightRef.current) return;
      socialActionInFlightRef.current = true;
      setBusy(true);
      try {
        await removeFriend(friendUserId, session);
        if (selectedFriendStats?.userId === friendUserId) {
          setSelectedFriendStats(null);
        }
        setStatusMsg({ text: `Removed ${label}.` });
        await refreshAll();
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Could not remove friend',
          isError: true,
        });
      } finally {
        socialActionInFlightRef.current = false;
        setBusy(false);
      }
    },
    [refreshAll, selectedFriendStats?.userId, session]
  );

  const toggleFriendStats = useCallback(
    async (friendUserId: string) => {
      if (!session || socialActionInFlightRef.current) return;
      if (selectedFriendStats?.userId === friendUserId) {
        setSelectedFriendStats(null);
        return;
      }
      socialActionInFlightRef.current = true;
      setBusy(true);
      try {
        const stats = await fetchFriendStats(friendUserId, session);
        setSelectedFriendStats(stats);
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Failed to load friend stats',
          isError: true,
        });
      } finally {
        socialActionInFlightRef.current = false;
        setBusy(false);
      }
    },
    [selectedFriendStats?.userId, session]
  );

  useEffect(() => {
    setExtraCloudRuns([]);
    setRunsCursor(null);
    setRunsExhausted(false);
  }, [session?.userId]);

  const mergedMyStats = useMemo(() => {
    if (!myStats) return null;
    if (extraCloudRuns.length === 0) return myStats;
    const byId = new Map<string, ApiRunRecord>();
    for (const r of myStats.recentRuns) {
      if (r?.runId) byId.set(r.runId, r);
    }
    for (const r of extraCloudRuns) {
      if (r?.runId && !byId.has(r.runId)) byId.set(r.runId, r);
    }
    const mergedRuns = Array.from(byId.values()).sort((a, b) =>
      (b.playedAt || '').localeCompare(a.playedAt || '')
    );
    return { ...myStats, recentRuns: mergedRuns };
  }, [extraCloudRuns, myStats]);

  const hasMoreCloudRuns = Boolean(
    session &&
      mergedMyStats &&
      !runsExhausted &&
      (runsCursor !== null || mergedMyStats.totalRuns > mergedMyStats.recentRuns.length)
  );

  const loadMoreRuns = useCallback(async () => {
    if (!session || loadMoreRunsInFlightRef.current || runsExhausted) return;
    loadMoreRunsInFlightRef.current = true;
    setLoadingMoreRuns(true);
    try {
      const page = await fetchMyRuns(session, { limit: 20, cursor: runsCursor });
      if (!mountedRef.current) return;
      if (page.items.length > 0) {
        setExtraCloudRuns((prev) => {
          const byId = new Map(prev.map((r) => [r.runId, r]));
          for (const item of page.items) {
            if (item?.runId) byId.set(item.runId, item);
          }
          return Array.from(byId.values());
        });
      }
      setRunsCursor(page.nextCursor);
      if (!page.hasMore || !page.nextCursor) {
        setRunsExhausted(true);
      }
    } catch (err) {
      if (mountedRef.current) {
        setStatusMsg({
          text: err instanceof Error ? err.message : 'Failed to load older runs',
          isError: true,
        });
      }
    } finally {
      loadMoreRunsInFlightRef.current = false;
      if (mountedRef.current) {
        setLoadingMoreRuns(false);
      }
    }
  }, [runsCursor, runsExhausted, session]);

  const canClaimLatest = Boolean(latestClaimableRun && !claimedIds.has(latestClaimableRun.id));
  const friendCode = friendsData?.myFriendCode || mergedMyStats?.friendCode || null;
  const incomingFriendCount = friendsData?.incomingRequests.length ?? 0;

  return {
    apiConfigured: IS_API_CONFIGURED,
    apiOnline,
    scope: effectiveScope,
    setScope,
    leaderboard,
    myStats: mergedMyStats,
    hasMoreCloudRuns,
    loadingMoreRuns,
    loadMoreRuns,
    friendsData,
    selectedFriendStats,
    friendCode,
    incomingFriendCount,
    canClaimLatest,
    statusMsg,
    busy,
    refreshAll,
    signIn,
    signUp,
    signOut,
    saveProfile,
    inviteFriend,
    acceptInvite,
    declineInvite,
    unfriend,
    toggleFriendStats,
  };
}
