import { useCallback, useEffect, useState } from 'react';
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
  fetchMyStats,
  loadClaimedRunIds,
  markRunClaimed,
  removeFriend,
  sendFriendRequest,
  updateMyProfile,
  type DevAuthSession,
  type FriendsOverviewResponse,
  type LeaderboardEntry,
  type PlayerStatsResponse,
} from '../game/apiClient';
import { DEATH_CAUSE_META, ZONE_META } from '../game/storage';
import type { CauseOfEnd, RunStats, StratumId } from '../game/types';

export type SocialSection = 'leaderboard' | 'friends';

interface SocialPanelProps {
  section: SocialSection;
  session: DevAuthSession | null;
  onSessionChange: (next: DevAuthSession | null) => void;
  latestClaimableRun: RunStats | null;
  syncVersion: number;
  onFriendAlertChange?: (incomingCount: number) => void;
}

type LeaderboardScope = 'global' | 'daily' | 'friends';

function causeMeta(cause: CauseOfEnd): { label: string; color: string } {
  if (cause === 'escaped') return { label: 'Escaped', color: '#34d399' };
  const found = DEATH_CAUSE_META.find((m) => m.cause === cause);
  return found ? { label: found.shortLabel, color: found.color } : { label: cause, color: '#94a3b8' };
}

function zoneLabel(zone: StratumId): string {
  return ZONE_META.find((z) => z.zone === zone)?.label ?? zone;
}

export function SocialPanel({
  section,
  session,
  onSessionChange,
  latestClaimableRun,
  syncVersion,
  onFriendAlertChange,
}: SocialPanelProps) {
  const [apiOnline, setApiOnline] = useState<boolean | null>(IS_API_CONFIGURED ? null : false);
  const [scope, setScope] = useState<LeaderboardScope>('global');

  const [loginUserId, setLoginUserId] = useState('rick');
  const [loginDisplayName, setLoginDisplayName] = useState('');

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myStats, setMyStats] = useState<PlayerStatsResponse | null>(null);
  const [friendsData, setFriendsData] = useState<FriendsOverviewResponse | null>(null);
  const [selectedFriendStats, setSelectedFriendStats] = useState<PlayerStatsResponse | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [editHandle, setEditHandle] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');

  const [friendTarget, setFriendTarget] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [claimedIds, setClaimedIds] = useState<Set<string>>(() => loadClaimedRunIds());
  const [busy, setBusy] = useState(false);

  const effectiveScope: LeaderboardScope = scope === 'friends' && !session ? 'global' : scope;

  const refreshAll = useCallback(async () => {
    if (!IS_API_CONFIGURED) {
      setApiOnline(false);
      onFriendAlertChange?.(0);
      return;
    }

    try {
      await checkApiHealth();
      setApiOnline(true);
    } catch {
      setApiOnline(false);
      onFriendAlertChange?.(0);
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
      onFriendAlertChange?.(0);
      return;
    }

    try {
      const [stats, friends] = await Promise.all([
        fetchMyStats(session),
        fetchFriendsOverview(session),
      ]);
      setMyStats(stats);
      setFriendsData(friends);
      onFriendAlertChange?.(friends.incomingRequests.length);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setStatusMsg({ text: err.message, isError: true });
      }
    }
  }, [effectiveScope, onFriendAlertChange, session]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll, syncVersion]);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const uid = loginUserId.trim().replace(/\s+/g, '_');
    if (uid.length < 2) {
      setStatusMsg({ text: 'User ID must be at least 2 characters.', isError: true });
      return;
    }
    const name = loginDisplayName.trim() || uid;
    onSessionChange({ userId: uid, displayName: name });
    setStatusMsg({ text: `Signed in as ${name} (local dev)` });
  };

  const handleSignOut = () => {
    onSessionChange(null);
    setEditingProfile(false);
    setSelectedFriendStats(null);
    setStatusMsg({ text: 'Switched back to Guest mode.' });
  };

  const handleCopyFriendCode = async () => {
    const code = friendsData?.myFriendCode || myStats?.friendCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      window.prompt('Your Friend Code:', code);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      const updated = await updateMyProfile(
        {
          handle: editHandle.trim() || undefined,
          displayName: editDisplayName.trim() || undefined,
        },
        session
      );
      setMyStats(updated);
      onSessionChange({ userId: session.userId, displayName: updated.displayName });
      setEditingProfile(false);
      setStatusMsg({ text: `Updated profile (@${updated.handle}).` });
      await refreshAll();
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Failed to update profile',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClaimLatest = async () => {
    if (!session || !latestClaimableRun) return;
    setBusy(true);
    try {
      const updated = await claimGuestRun(latestClaimableRun, session);
      markRunClaimed(latestClaimableRun.id);
      setClaimedIds(loadClaimedRunIds());
      setMyStats(updated);
      setStatusMsg({
        text: `Claimed ${latestClaimableRun.depthMeters}m (${latestClaimableRun.score.toLocaleString()} pts)!`,
      });
      await refreshAll();
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Failed to claim guest run',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !friendTarget.trim()) return;
    setBusy(true);
    try {
      await sendFriendRequest(friendTarget.trim(), session);
      setFriendTarget('');
      setStatusMsg({ text: 'Friend request sent!' });
      await refreshAll();
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Could not send request',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFriendAction = async (fn: () => Promise<unknown>, successText: string) => {
    setBusy(true);
    try {
      await fn();
      setStatusMsg({ text: successText });
      await refreshAll();
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Action failed',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFriendStats = async (friendUserId: string) => {
    if (!session) return;
    if (selectedFriendStats?.userId === friendUserId) {
      setSelectedFriendStats(null);
      return;
    }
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
      setBusy(false);
    }
  };

  const canClaimLatest = Boolean(latestClaimableRun && !claimedIds.has(latestClaimableRun.id));
  const friendCode = friendsData?.myFriendCode || myStats?.friendCode;

  if (!IS_API_CONFIGURED) {
    return (
      <div className="social-offline-box">
        <span className="api-status-pill offline">Guest Mode</span>
        <p className="mode-hint" style={{ margin: '8px 0 0' }}>
          Cloud leaderboards &amp; friend accounts connect once the Spring Boot API URL is set (
          <code>VITE_API_BASE_URL</code>). Local Guest stats &amp; runs work offline.
        </p>
      </div>
    );
  }

  if (apiOnline === false) {
    return (
      <div className="social-offline-box">
        <div className="social-user-top">
          <span className="api-status-pill offline">API Offline</span>
          <button type="button" className="stats-mini-btn" onClick={() => void refreshAll()}>
            Reconnect
          </button>
        </div>
        <p className="mode-hint" style={{ margin: '8px 0 0' }}>
          Start <code>apps/api</code> on port <code>8080</code> for live leaderboards &amp;
          friends. Local Guest runs stay saved automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="social-embedded">
      {/* Compact Account & Claim Header */}
      {!session ? (
        <form className="social-auth-form" onSubmit={handleSignIn}>
          <div className="social-auth-header">
            <span className="api-status-pill online">API Online</span>
            <span className="social-hint-inline">
              {canClaimLatest && latestClaimableRun
                ? `Sign in to claim ${latestClaimableRun.depthMeters}m run`
                : 'Sign in to track cloud stats & friends'}
            </span>
          </div>
          <div className="social-input-row">
            <input
              type="text"
              className="social-input"
              placeholder="Dev User ID (e.g. rick)"
              aria-label="Dev User ID"
              value={loginUserId}
              onChange={(e) => setLoginUserId(e.target.value)}
            />
            <input
              type="text"
              className="social-input"
              placeholder="Display Name"
              aria-label="Display Name"
              value={loginDisplayName}
              onChange={(e) => setLoginDisplayName(e.target.value)}
            />
          </div>
          <button type="submit" className="stats-mini-btn accent" style={{ alignSelf: 'flex-start' }}>
            Sign In (Local Dev)
          </button>
        </form>
      ) : (
        <div className="social-user-bar">
          <div className="social-user-top">
            <div>
              <strong style={{ color: '#f8fafc', fontSize: 12.5 }}>
                {myStats?.displayName || session.displayName}
              </strong>{' '}
              <span style={{ color: '#94a3b8', fontSize: 11 }}>
                @{myStats?.handle || session.userId}
              </span>
            </div>
            <div className="stats-action-row">
              {friendCode && (
                <button
                  type="button"
                  className="stats-mini-btn accent"
                  title="Copy your friend code"
                  onClick={handleCopyFriendCode}
                >
                  {copiedCode ? 'Copied!' : friendCode}
                </button>
              )}
              <button
                type="button"
                className="stats-mini-btn"
                onClick={() => {
                  setEditHandle(myStats?.handle || '');
                  setEditDisplayName(myStats?.displayName || session.displayName);
                  setEditingProfile((v) => !v);
                }}
              >
                {editingProfile ? 'Cancel' : 'Edit'}
              </button>
              <button type="button" className="stats-mini-btn" onClick={handleSignOut}>
                Sign Out
              </button>
            </div>
          </div>

          {myStats && (
            <div className="cloud-mini-strip">
              <span>
                Cloud Best: <strong style={{ color: '#fbbf24' }}>{myStats.bestDepth}m</strong>
              </span>
              <span>
                <strong style={{ color: '#34d399' }}>{myStats.bestScore.toLocaleString()}</strong> pts
              </span>
              <span>
                {myStats.totalRuns} runs / {myStats.totalEscapes} escapes
              </span>
            </div>
          )}

          {editingProfile && (
            <form className="social-edit-form" onSubmit={handleSaveProfile}>
              <input
                type="text"
                className="social-input"
                placeholder="handle (3-24 chars)"
                aria-label="New handle"
                value={editHandle}
                onChange={(e) => setEditHandle(e.target.value)}
              />
              <input
                type="text"
                className="social-input"
                placeholder="Display name"
                aria-label="New display name"
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
              />
              <button type="submit" className="stats-mini-btn accent" disabled={busy}>
                Save
              </button>
            </form>
          )}

          {canClaimLatest && latestClaimableRun && (
            <div className="claim-banner">
              <span>
                Claim guest run: <strong>{latestClaimableRun.depthMeters}m</strong> •{' '}
                {latestClaimableRun.score.toLocaleString()} pts
              </span>
              <button
                type="button"
                className="stats-mini-btn accent"
                disabled={busy}
                onClick={handleClaimLatest}
              >
                Claim
              </button>
            </div>
          )}
        </div>
      )}

      {statusMsg && (
        <div className={`social-feedback ${statusMsg.isError ? 'error' : 'ok'}`}>
          {statusMsg.text}
        </div>
      )}

      {/* Section: Leaderboard */}
      {section === 'leaderboard' && (
        <div className="social-tab-body">
          <div className="social-subtabs">
            <button
              type="button"
              className={`stats-mini-btn ${effectiveScope === 'global' ? 'accent' : ''}`}
              onClick={() => setScope('global')}
            >
              Global
            </button>
            <button
              type="button"
              className={`stats-mini-btn ${effectiveScope === 'daily' ? 'accent' : ''}`}
              onClick={() => setScope('daily')}
            >
              Daily
            </button>
            {session && (
              <button
                type="button"
                className={`stats-mini-btn ${effectiveScope === 'friends' ? 'accent' : ''}`}
                onClick={() => setScope('friends')}
              >
                Friends
              </button>
            )}
          </div>

          {leaderboard.length === 0 ? (
            <p className="guest-note" style={{ marginTop: 8 }}>
              No runs posted on this board yet. Finish a run to set the pace!
            </p>
          ) : (
            <div className="run-history" style={{ marginTop: 8 }}>
              {leaderboard.map((entry) => {
                const meta = causeMeta(entry.causeOfEnd);
                return (
                  <div key={entry.runId} className="run-row">
                    <span className="lb-left">
                      <strong
                        style={{
                          color:
                            entry.rank === 1
                              ? '#fbbf24'
                              : entry.rank === 2
                              ? '#e2e8f0'
                              : entry.rank === 3
                              ? '#fb923c'
                              : '#64748b',
                          marginRight: 6,
                        }}
                      >
                        #{entry.rank}
                      </strong>
                      <strong>{entry.displayName}</strong>{' '}
                      <span style={{ color: '#64748b', fontSize: 10.5 }}>
                        • {entry.depthMeters}m
                      </span>{' '}
                      <span style={{ color: meta.color, fontSize: 10.5 }}>• {meta.label}</span>
                    </span>
                    <span style={{ color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                      {entry.score.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Section: Friends */}
      {section === 'friends' && (
        <div className="social-tab-body">
          {!session ? (
            <p className="guest-note" style={{ marginTop: 8 }}>
              Sign in above to get your shareable <code>RICK-XXXX</code> friend code, add friends,
              and compare digging stats.
            </p>
          ) : (
            <>
              <form className="social-add-friend" onSubmit={handleSendFriendRequest}>
                <input
                  type="text"
                  className="social-input"
                  placeholder="Add friend (RICK-XXXX or @handle)"
                  aria-label="Friend code or handle"
                  value={friendTarget}
                  onChange={(e) => setFriendTarget(e.target.value)}
                />
                <button
                  type="submit"
                  className="stats-mini-btn accent"
                  disabled={busy || !friendTarget.trim()}
                >
                  Add
                </button>
              </form>

              {friendsData && friendsData.incomingRequests.length > 0 && (
                <div className="friend-section">
                  <div className="friend-section-label">Incoming Requests</div>
                  {friendsData.incomingRequests.map((req) => (
                    <div key={req.requestId} className="run-row">
                      <span>
                        <strong>{req.peerDisplayName}</strong>{' '}
                        <span style={{ color: '#64748b', fontSize: 10.5 }}>@{req.peerHandle}</span>
                      </span>
                      <div className="stats-action-row">
                        <button
                          type="button"
                          className="stats-mini-btn accent"
                          disabled={busy}
                          onClick={() =>
                            void handleFriendAction(
                              () => acceptFriendRequest(req.requestId, session),
                              `Added ${req.peerDisplayName}!`
                            )
                          }
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="stats-mini-btn"
                          disabled={busy}
                          onClick={() =>
                            void handleFriendAction(
                              () => declineFriendRequest(req.requestId, session),
                              'Request declined.'
                            )
                          }
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {friendsData && friendsData.outgoingRequests.length > 0 && (
                <div className="friend-section">
                  <div className="friend-section-label">Sent Requests</div>
                  {friendsData.outgoingRequests.map((req) => (
                    <div key={req.requestId} className="run-row">
                      <span>
                        <strong>{req.peerDisplayName}</strong>{' '}
                        <span style={{ color: '#64748b', fontSize: 10.5 }}>@{req.peerHandle}</span>
                      </span>
                      <button
                        type="button"
                        className="stats-mini-btn"
                        disabled={busy}
                        onClick={() =>
                          void handleFriendAction(
                            () => declineFriendRequest(req.requestId, session),
                            'Request canceled.'
                          )
                        }
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="friend-section">
                <div className="friend-section-label">
                  Friends ({friendsData?.friends.length ?? 0})
                </div>
                {!friendsData || friendsData.friends.length === 0 ? (
                  <p className="guest-note" style={{ marginTop: 4 }}>
                    No friends yet. Share your code <code>{friendCode}</code> or add someone by
                    code/handle.
                  </p>
                ) : (
                  friendsData.friends.map((friend) => {
                    const expanded = selectedFriendStats?.userId === friend.userId;
                    return (
                      <div key={friend.userId} className="friend-card">
                        <div className="friend-card-top">
                          <div>
                            <strong style={{ color: '#f8fafc', fontSize: 12 }}>
                              {friend.displayName}
                            </strong>{' '}
                            <span style={{ color: '#64748b', fontSize: 10.5 }}>
                              @{friend.handle}
                            </span>
                            <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 2 }}>
                              Best:{' '}
                              <strong style={{ color: '#fbbf24' }}>{friend.bestDepth}m</strong> •{' '}
                              {friend.bestScore.toLocaleString()} pts • {friend.totalRuns} runs
                            </div>
                          </div>
                          <div className="stats-action-row">
                            <button
                              type="button"
                              className={`stats-mini-btn ${expanded ? 'accent' : ''}`}
                              disabled={busy}
                              onClick={() => void handleToggleFriendStats(friend.userId)}
                            >
                              {expanded ? 'Hide' : 'Stats'}
                            </button>
                            <button
                              type="button"
                              className="stats-mini-btn"
                              disabled={busy}
                              onClick={() =>
                                void handleFriendAction(
                                  () => removeFriend(friend.userId, session),
                                  `Removed ${friend.displayName}.`
                                )
                              }
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        {expanded && selectedFriendStats && (
                          <div className="death-detail-card" style={{ marginTop: 6 }}>
                            <div className="death-detail-grid">
                              <div className="death-detail-item">
                                <span className="death-detail-label">Escapes</span>
                                <span className="death-detail-val" style={{ color: '#34d399' }}>
                                  {selectedFriendStats.totalEscapes} /{' '}
                                  {selectedFriendStats.totalRuns}
                                </span>
                              </div>
                              <div className="death-detail-item">
                                <span className="death-detail-label">Best Enlightened</span>
                                <span className="death-detail-val" style={{ color: '#f472b6' }}>
                                  {selectedFriendStats.bestEnlightenedSeconds.toFixed(1)}s
                                </span>
                              </div>
                            </div>
                            {selectedFriendStats.recentRuns.length > 0 && (
                              <div className="run-history" style={{ marginTop: 4 }}>
                                {selectedFriendStats.recentRuns.slice(0, 3).map((r) => {
                                  const m = causeMeta(r.causeOfEnd);
                                  return (
                                    <div key={r.runId} className="run-row">
                                      <span>
                                        <strong>{r.depthMeters}m</strong>{' '}
                                        <span style={{ color: m.color, fontSize: 10.5 }}>
                                          • {m.label}
                                        </span>{' '}
                                        <span style={{ color: '#64748b', fontSize: 10 }}>
                                          ({zoneLabel(r.endStratum)})
                                        </span>
                                      </span>
                                      <span>{r.score.toLocaleString()} pts</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
