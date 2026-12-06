import { useState } from 'react';
import type { DevAuthSession, PlayerStatsResponse } from '../game/apiClient';
import type { RunStats } from '../game/types';

interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AccountBarProps {
  apiConfigured: boolean;
  apiOnline: boolean | null;
  session: DevAuthSession | null;
  myStats: PlayerStatsResponse | null;
  friendCode: string | null;
  latestClaimableRun: RunStats | null;
  canClaimLatest: boolean;
  busy: boolean;
  statusMsg: { text: string; isError?: boolean } | null;
  onRefresh: () => Promise<void>;
  onSignIn: (username: string, password: string) => Promise<AuthActionResult>;
  onSignUp: (
    username: string,
    displayName: string,
    password: string,
    confirmPassword: string
  ) => Promise<AuthActionResult>;
  onSignOut: () => void;
  onSaveProfile: (handle: string, displayName: string) => Promise<boolean>;
  onClaimLatest: () => Promise<void>;
}

export function AccountBar({
  apiConfigured,
  apiOnline,
  session,
  myStats,
  friendCode,
  latestClaimableRun,
  canClaimLatest,
  busy,
  statusMsg,
  onRefresh,
  onSignIn,
  onSignUp,
  onSignOut,
  onSaveProfile,
  onClaimLatest,
}: AccountBarProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [editing, setEditing] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editHandle, setEditHandle] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyCode = async () => {
    if (!friendCode) return;
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      window.prompt('Your Friend Code:', friendCode);
    }
  };

  if (!apiConfigured) {
    return (
      <div className="account-strip">
        <div className="account-strip-top">
          <span className="api-status-pill offline">Guest Mode</span>
          <span className="account-strip-copy">
            Sign in &amp; cloud ranks connect once backend URL is set.
          </span>
        </div>
      </div>
    );
  }

  if (apiOnline === false) {
    return (
      <div className="account-strip">
        <div className="account-strip-top">
          <span className="api-status-pill offline">Guest Mode • API Offline</span>
          <button type="button" className="stats-mini-btn" onClick={() => void onRefresh()}>
            Reconnect
          </button>
        </div>
        <div className="account-strip-sub">
          Start <code>apps/api</code> on <code>8080</code> to sign in, sync scores &amp; add friends.
        </div>
      </div>
    );
  }

  return (
    <div className="account-strip">
      {!session ? (
        <>
          <div className="account-strip-top">
            <div className="account-strip-prompt">
              <span className="api-status-pill online">Guest</span>
              <span className="account-strip-copy">
                Please sign in / sign up to save ranks &amp; friends
              </span>
            </div>
            <button
              type="button"
              className="stats-mini-btn accent"
              onClick={() => setFormOpen((v) => !v)}
            >
              {formOpen ? 'Close' : 'Sign In / Up'}
            </button>
          </div>

          {canClaimLatest && latestClaimableRun && !formOpen && (
            <div className="account-strip-sub" style={{ color: '#fbbf24' }}>
              Unclaimed run: {latestClaimableRun.depthMeters}m (
              {latestClaimableRun.score.toLocaleString()} pts)
            </div>
          )}

          {formOpen && (
            <form
              className="account-inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                setFormError(null);
                const run =
                  authMode === 'signup'
                    ? onSignUp(
                        usernameInput,
                        displayNameInput,
                        passwordInput,
                        confirmPasswordInput
                      )
                    : onSignIn(usernameInput, passwordInput);
                void run.then((res) => {
                  if (res.ok) {
                    setPasswordInput('');
                    setConfirmPasswordInput('');
                    setFormError(null);
                    setFormOpen(false);
                  } else if (res.error) {
                    setFormError(res.error);
                  }
                });
              }}
            >
              <div className="auth-mode-tabs" role="tablist" aria-label="Account authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  className={`stats-mini-btn ${authMode === 'signup' ? 'accent' : ''}`}
                  onClick={() => {
                    setAuthMode('signup');
                    setFormError(null);
                  }}
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'login'}
                  className={`stats-mini-btn ${authMode === 'login' ? 'accent' : ''}`}
                  onClick={() => {
                    setAuthMode('login');
                    setFormError(null);
                  }}
                >
                  Sign In
                </button>
              </div>

              {authMode === 'signup' ? (
                <>
                  <div className="social-input-row">
                    <input
                      type="text"
                      className="social-input"
                      autoComplete="username"
                      placeholder="Username (2-24 chars)"
                      aria-label="Username"
                      value={usernameInput}
                      onChange={(e) => {
                        setUsernameInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                    <input
                      type="text"
                      className="social-input"
                      autoComplete="nickname"
                      placeholder="Display Name (opt.)"
                      aria-label="Display Name"
                      value={displayNameInput}
                      onChange={(e) => {
                        setDisplayNameInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                  </div>
                  <div className="social-input-row">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="social-input"
                      autoComplete="new-password"
                      placeholder="Password"
                      aria-label="Password"
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="social-input"
                      autoComplete="new-password"
                      placeholder="Confirm Password"
                      aria-label="Confirm Password"
                      value={confirmPasswordInput}
                      onChange={(e) => {
                        setConfirmPasswordInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                  </div>
                </>
              ) : (
                <div className="social-input-row">
                  <input
                    type="text"
                    className="social-input"
                    autoComplete="username"
                    placeholder="Username"
                    aria-label="Username"
                    value={usernameInput}
                    onChange={(e) => {
                      setUsernameInput(e.target.value);
                      setFormError(null);
                    }}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="social-input"
                    autoComplete="current-password"
                    placeholder="Password"
                    aria-label="Password"
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      setFormError(null);
                    }}
                  />
                </div>
              )}

              {formError && <div className="auth-inline-error">{formError}</div>}

              <div className="account-form-footer">
                <button
                  type="button"
                  className="stats-mini-btn"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
                <button type="submit" className="stats-mini-btn accent" disabled={busy}>
                  {authMode === 'signup' ? 'Create Account' : 'Sign In'}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <>
          <div className="account-strip-top">
            <div className="account-identity">
              <strong style={{ color: '#f8fafc', fontSize: 12 }}>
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
                  onClick={handleCopyCode}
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
                  setEditing((v) => !v);
                }}
              >
                {editing ? 'Cancel' : 'Edit'}
              </button>
              <button type="button" className="stats-mini-btn" onClick={onSignOut}>
                Sign Out
              </button>
            </div>
          </div>

          {myStats && (
            <div className="account-cloud-line">
              <span>
                Best: <strong style={{ color: '#fbbf24' }}>{myStats.bestDepth}m</strong> •{' '}
                <strong style={{ color: '#34d399' }}>{myStats.bestScore.toLocaleString()}</strong>{' '}
                pts
              </span>
              <span>
                {myStats.totalRuns} runs / {myStats.totalEscapes} escapes
              </span>
            </div>
          )}

          {editing && (
            <form
              className="account-inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                void onSaveProfile(editHandle, editDisplayName).then((ok) => {
                  if (ok) setEditing(false);
                });
              }}
            >
              <div className="social-input-row">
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
              </div>
              <div className="account-form-footer">
                <span />
                <button type="submit" className="stats-mini-btn accent" disabled={busy}>
                  Save Profile
                </button>
              </div>
            </form>
          )}

          {canClaimLatest && latestClaimableRun && (
            <div className="claim-banner" style={{ marginTop: 4 }}>
              <span>
                Claim guest run: <strong>{latestClaimableRun.depthMeters}m</strong> •{' '}
                {latestClaimableRun.score.toLocaleString()} pts
              </span>
              <button
                type="button"
                className="stats-mini-btn accent"
                disabled={busy}
                onClick={() => void onClaimLatest()}
              >
                Claim
              </button>
            </div>
          )}
        </>
      )}

      {statusMsg && (
        <div className={`social-feedback ${statusMsg.isError ? 'error' : 'ok'}`}>
          {statusMsg.text}
        </div>
      )}
    </div>
  );
}
