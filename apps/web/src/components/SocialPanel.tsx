import { useState } from 'react';
import type {
  DevAuthSession,
  FriendsOverviewResponse,
  LeaderboardEntry,
  PlayerStatsResponse,
} from '../game/apiClient';
import { DEATH_CAUSE_META, ZONE_META } from '../game/storage';
import type { LeaderboardScope } from '../game/useSocialState';
import type { CauseOfEnd, StratumId } from '../game/types';

export type SocialSection = 'ranks' | 'friends';

interface SocialPanelProps {
  section: SocialSection;
  apiConfigured: boolean;
  apiOnline: boolean | null;
  session: DevAuthSession | null;
  scope: LeaderboardScope;
  leaderboard: LeaderboardEntry[];
  friendsData: FriendsOverviewResponse | null;
  selectedFriendStats: PlayerStatsResponse | null;
  friendCode: string | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onScopeChange: (scope: LeaderboardScope) => void;
  onInviteFriend: (target: string) => Promise<boolean>;
  onAcceptInvite: (requestId: string, label: string) => Promise<void>;
  onDeclineInvite: (requestId: string, message: string) => Promise<void>;
  onRemoveFriend: (friendUserId: string, label: string) => Promise<void>;
  onToggleFriendStats: (friendUserId: string) => Promise<void>;
}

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
  apiConfigured,
  apiOnline,
  session,
  scope,
  leaderboard,
  friendsData,
  selectedFriendStats,
  friendCode,
  busy,
  onRefresh,
  onScopeChange,
  onInviteFriend,
  onAcceptInvite,
  onDeclineInvite,
  onRemoveFriend,
  onToggleFriendStats,
}: SocialPanelProps) {
  const [friendTarget, setFriendTarget] = useState('');

  if (!apiConfigured) {
    return (
      <div className="social-offline-box">
        <span className="api-status-pill offline">Guest Mode</span>
        <p className="mode-hint" style={{ margin: '8px 0 0' }}>
          Cloud leaderboards &amp; friend accounts connect once the backend URL (
          <code>VITE_API_BASE_URL</code>) is configured. Local Guest stats work offline.
        </p>
      </div>
    );
  }

  if (apiOnline === false) {
    return (
      <div className="social-offline-box">
        <div className="social-user-top">
          <span className="api-status-pill offline">API Offline</span>
          <button type="button" className="stats-mini-btn" onClick={() => void onRefresh()}>
            Reconnect
          </button>
        </div>
        <p className="mode-hint" style={{ margin: '8px 0 0' }}>
          Start <code>apps/api</code> on port <code>8080</code> for live leaderboards &amp; friend
          accounts. Local Guest runs stay saved automatically.
        </p>
      </div>
    );
  }

  if (section === 'ranks') {
    return (
      <div className="social-tab-body">
        <div className="below-toolbar">
          <div className="social-subtabs" style={{ marginTop: 0 }}>
            <button
              type="button"
              className={`stats-mini-btn ${scope === 'global' ? 'accent' : ''}`}
              onClick={() => onScopeChange('global')}
            >
              Global
            </button>
            <button
              type="button"
              className={`stats-mini-btn ${scope === 'daily' ? 'accent' : ''}`}
              onClick={() => onScopeChange('daily')}
            >
              Daily
            </button>
            {session && (
              <button
                type="button"
                className={`stats-mini-btn ${scope === 'friends' ? 'accent' : ''}`}
                onClick={() => onScopeChange('friends')}
              >
                Friends
              </button>
            )}
          </div>
          {!session && (
            <span className="social-hint-inline">
              Sign in inside Live Run to track your account &amp; filter by Friends
            </span>
          )}
        </div>

        {leaderboard.length === 0 ? (
          <p className="guest-note" style={{ marginTop: 10 }}>
            No runs posted on this board yet. Finish a run to set the pace!
          </p>
        ) : (
          <div className="below-grid-list">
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
                    {entry.score.toLocaleString()} pts
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="social-tab-body">
      {!session ? (
        <p className="guest-note" style={{ marginTop: 6 }}>
          Please sign in or sign up inside the <strong>Live Run</strong> panel to get your
          shareable <code>RICK-XXXX</code> friend code, add friends, and inspect their stats.
        </p>
      ) : (
        <>
          <form
            className="social-add-friend"
            onSubmit={(e) => {
              e.preventDefault();
              void onInviteFriend(friendTarget).then((ok) => {
                if (ok) setFriendTarget('');
              });
            }}
          >
            <input
              type="text"
              className="social-input"
              placeholder="Add friend by code (RICK-XXXX), @handle, or user ID"
              aria-label="Friend code or handle"
              value={friendTarget}
              onChange={(e) => setFriendTarget(e.target.value)}
            />
            <button
              type="submit"
              className="stats-mini-btn accent"
              disabled={busy || !friendTarget.trim()}
            >
              Add Friend
            </button>
          </form>

          {friendsData && friendsData.incomingRequests.length > 0 && (
            <div className="friend-section">
              <div className="friend-section-label">Incoming Requests</div>
              <div className="below-grid-list">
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
                        onClick={() => void onAcceptInvite(req.requestId, req.peerDisplayName)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="stats-mini-btn"
                        disabled={busy}
                        onClick={() => void onDeclineInvite(req.requestId, 'Request declined.')}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {friendsData && friendsData.outgoingRequests.length > 0 && (
            <div className="friend-section">
              <div className="friend-section-label">Sent Requests</div>
              <div className="below-grid-list">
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
                      onClick={() => void onDeclineInvite(req.requestId, 'Request canceled.')}
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="friend-section">
            <div className="friend-section-label">
              Friends ({friendsData?.friends.length ?? 0})
            </div>
            {!friendsData || friendsData.friends.length === 0 ? (
              <p className="guest-note" style={{ marginTop: 4 }}>
                No friends yet. Share your code <code>{friendCode}</code> from Live Run or add
                someone above.
              </p>
            ) : (
              <div className="below-grid-list">
                {friendsData.friends.map((friend) => {
                  const expanded = selectedFriendStats?.userId === friend.userId;
                  return (
                    <div key={friend.userId} className="friend-card">
                      <div className="friend-card-top">
                        <div>
                          <strong style={{ color: '#f8fafc', fontSize: 12 }}>
                            {friend.displayName}
                          </strong>{' '}
                          <span style={{ color: '#64748b', fontSize: 10.5 }}>@{friend.handle}</span>
                          <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 2 }}>
                            Best: <strong style={{ color: '#fbbf24' }}>{friend.bestDepth}m</strong>{' '}
                            • {friend.bestScore.toLocaleString()} pts • {friend.totalRuns} runs
                          </div>
                        </div>
                        <div className="stats-action-row">
                          <button
                            type="button"
                            className={`stats-mini-btn ${expanded ? 'accent' : ''}`}
                            disabled={busy}
                            onClick={() => void onToggleFriendStats(friend.userId)}
                          >
                            {expanded ? 'Hide' : 'Stats'}
                          </button>
                          <button
                            type="button"
                            className="stats-mini-btn"
                            disabled={busy}
                            onClick={() => void onRemoveFriend(friend.userId, friend.displayName)}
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
                                {selectedFriendStats.totalEscapes} / {selectedFriendStats.totalRuns}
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
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
