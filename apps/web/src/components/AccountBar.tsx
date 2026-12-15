import { useEffect, useRef, useState } from 'react';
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
  authModalOpen?: boolean;
  onAuthModalOpenChange?: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onSignIn: (username: string, password: string) => Promise<AuthActionResult>;
  onSignUp: (
    username: string,
    displayName: string,
    password: string,
    confirmPassword: string
  ) => Promise<AuthActionResult>;
  onSignOut: () => void;
  onSaveProfile: (handle: string, displayName: string) => Promise<AuthActionResult>;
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
  authModalOpen,
  onAuthModalOpenChange,
  onRefresh,
  onSignIn,
  onSignUp,
  onSignOut,
  onSaveProfile,
}: AccountBarProps) {
  const [internalModalOpen, setInternalModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [editing, setEditing] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [editHandle, setEditHandle] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const isControlled = authModalOpen !== undefined && onAuthModalOpenChange !== undefined;
  const formOpen = isControlled ? authModalOpen : internalModalOpen;
  const setFormOpen = (next: boolean) => {
    if (isControlled) {
      onAuthModalOpenChange(next);
    } else {
      setInternalModalOpen(next);
    }
  };

  const isSubmitting = busy || submitting;
  const hasUnsavedClaimable = Boolean(
    !session && canClaimLatest && latestClaimableRun && latestClaimableRun.runToken
  );

  useEffect(() => {
    if (!formOpen && !editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setFormOpen(false);
        setEditing(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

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
      <div className="account-header-cluster">
        <span
          className="api-status-pill offline"
          title="Personal bests and run records are saved locally in this browser."
        >
          Guest Mode
        </span>
      </div>
    );
  }

  if (apiOnline === false) {
    return (
      <div className="account-header-cluster">
        <span
          className="api-status-pill offline"
          title={
            import.meta.env.DEV
              ? 'Start apps/api on port 8080 to enable cloud ranks and friends.'
              : 'Cloud leaderboards and friends are currently unavailable. Local stats remain saved.'
          }
        >
          Offline • Guest
        </span>
        <button type="button" className="header-chip-btn" onClick={() => void onRefresh()}>
          Reconnect
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="account-header-cluster">
        {!session ? (
          <>
            {hasUnsavedClaimable && latestClaimableRun && (
              <span
                className="header-claim-pill"
                title="Sign in or create an account to save this run to your cloud record."
              >
                Unsaved {latestClaimableRun.depthMeters}m run
              </span>
            )}
            <span className="api-status-pill online">Guest</span>
            <button
              type="button"
              className="header-chip-btn is-accent"
              disabled={isSubmitting}
              onClick={() => {
                setFormError(null);
                setFormOpen(true);
              }}
            >
              Sign In / Up
            </button>
          </>
        ) : (
          <>
            <div className="header-account-badge">
              <span className="header-account-name">{myStats?.displayName || session.displayName}</span>
              {(myStats?.handle || session.handle) && (
                <span className="header-account-handle">@{myStats?.handle || session.handle}</span>
              )}
            </div>
            {friendCode && (
              <button
                type="button"
                className="header-chip-btn is-accent"
                title="Copy your shareable friend code"
                onClick={handleCopyCode}
              >
                {copiedCode ? 'Copied!' : friendCode}
              </button>
            )}
            <button
              type="button"
              className="header-chip-btn"
              disabled={isSubmitting}
              onClick={() => {
                setEditHandle(myStats?.handle || session.handle || '');
                setEditDisplayName(myStats?.displayName || session.displayName);
                setProfileError(null);
                setEditing(true);
              }}
            >
              Profile
            </button>
            <button type="button" className="header-chip-btn" onClick={onSignOut}>
              Sign Out
            </button>
          </>
        )}
      </div>

      {statusMsg && (
        <div
          className={`header-toast ${statusMsg.isError ? 'error' : 'ok'}`}
          role="status"
          aria-live="polite"
        >
          {statusMsg.text}
        </div>
      )}

      {/* Auth Modal */}
      {!session && formOpen && (
        <div
          className="noir-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Account sign in or sign up"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) setFormOpen(false);
          }}
        >
          <div className="noir-modal-card">
            <div className="noir-modal-head">
              <div>
                <span className="title-badge" style={{ marginBottom: 4 }}>
                  Cloud Dossier
                </span>
                <h2 className="noir-modal-title">
                  {authMode === 'signup' ? 'Create Account' : 'Sign In'}
                </h2>
              </div>
              <button
                type="button"
                className="noir-modal-close"
                aria-label="Close account dialog"
                disabled={isSubmitting}
                onClick={() => setFormOpen(false)}
              >
                ×
              </button>
            </div>

            <p className="noir-modal-copy">
              Sync personal bests, post to daily &amp; global leaderboards, and swap friend codes.
            </p>

            {hasUnsavedClaimable && latestClaimableRun && (
              <div className="claim-banner" style={{ marginBottom: 12 }}>
                <span>
                  Unsaved run ready: <strong>{latestClaimableRun.depthMeters}m</strong> (
                  {latestClaimableRun.score.toLocaleString()} pts) — will save automatically.
                </span>
              </div>
            )}

            <form
              className="account-modal-form"
              aria-busy={isSubmitting}
              onSubmit={(e) => {
                e.preventDefault();
                if (submittingRef.current || busy) return;
                setFormError(null);
                submittingRef.current = true;
                setSubmitting(true);
                const run =
                  authMode === 'signup'
                    ? onSignUp(
                        usernameInput,
                        displayNameInput,
                        passwordInput,
                        confirmPasswordInput
                      )
                    : onSignIn(usernameInput, passwordInput);
                void run
                  .then((res) => {
                    if (res.ok) {
                      setPasswordInput('');
                      setConfirmPasswordInput('');
                      setFormError(null);
                      setFormOpen(false);
                    } else if (res.error) {
                      setFormError(res.error);
                    }
                  })
                  .finally(() => {
                    submittingRef.current = false;
                    setSubmitting(false);
                  });
              }}
            >
              <div className="auth-mode-tabs" role="tablist" aria-label="Account authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  className={`mode-toggle-btn ${authMode === 'signup' ? 'active' : ''}`}
                  disabled={isSubmitting}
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
                  className={`mode-toggle-btn ${authMode === 'login' ? 'active' : ''}`}
                  disabled={isSubmitting}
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
                      className="social-input modal-input"
                      autoComplete="username"
                      placeholder="Username (2-24 chars)"
                      aria-label="Username"
                      disabled={isSubmitting}
                      value={usernameInput}
                      onChange={(e) => {
                        setUsernameInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                    <input
                      type="text"
                      className="social-input modal-input"
                      autoComplete="nickname"
                      placeholder="Display Name (opt.)"
                      aria-label="Display Name"
                      disabled={isSubmitting}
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
                      className="social-input modal-input"
                      autoComplete="new-password"
                      placeholder="Password"
                      aria-label="Password"
                      disabled={isSubmitting}
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        setFormError(null);
                      }}
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="social-input modal-input"
                      autoComplete="new-password"
                      placeholder="Confirm Password"
                      aria-label="Confirm Password"
                      disabled={isSubmitting}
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
                    className="social-input modal-input"
                    autoComplete="username"
                    placeholder="Username"
                    aria-label="Username"
                    disabled={isSubmitting}
                    value={usernameInput}
                    onChange={(e) => {
                      setUsernameInput(e.target.value);
                      setFormError(null);
                    }}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="social-input modal-input"
                    autoComplete="current-password"
                    placeholder="Password"
                    aria-label="Password"
                    disabled={isSubmitting}
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      setFormError(null);
                    }}
                  />
                </div>
              )}

              {formError && <div className="auth-inline-error">{formError}</div>}

              {isSubmitting && (
                <div
                  className="auth-progress-wrap"
                  role="progressbar"
                  aria-busy="true"
                  aria-label={authMode === 'signup' ? 'Creating account' : 'Signing in'}
                >
                  <div className="auth-progress-track">
                    <div className="auth-progress-bar" />
                  </div>
                  <span className="auth-progress-label">
                    {authMode === 'signup'
                      ? 'Creating account & syncing…'
                      : 'Signing in & syncing…'}
                  </span>
                </div>
              )}

              <div className="account-form-footer" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="stats-mini-btn"
                  disabled={isSubmitting}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? 'Hide Password' : 'Show Password'}
                </button>
                <button type="submit" className="btn btn-primary modal-submit-btn" disabled={isSubmitting}>
                  {isSubmitting
                    ? authMode === 'signup'
                      ? 'Creating Account…'
                      : 'Signing In…'
                    : authMode === 'signup'
                      ? 'Create Account'
                      : 'Sign In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Edit Modal */}
      {session && editing && (
        <div
          className="noir-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit player profile"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) setEditing(false);
          }}
        >
          <div className="noir-modal-card">
            <div className="noir-modal-head">
              <div>
                <span className="title-badge" style={{ marginBottom: 4 }}>
                  Profile
                </span>
                <h2 className="noir-modal-title">Edit Digger Alias</h2>
              </div>
              <button
                type="button"
                className="noir-modal-close"
                aria-label="Close profile dialog"
                disabled={isSubmitting}
                onClick={() => setEditing(false)}
              >
                ×
              </button>
            </div>

            {myStats && (
              <div className="account-cloud-line" style={{ marginBottom: 12 }}>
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

            <form
              className="account-modal-form"
              aria-busy={isSubmitting}
              onSubmit={(e) => {
                e.preventDefault();
                if (submittingRef.current || busy) return;

                const cleanHandle = editHandle.trim();
                const cleanDisplayName = editDisplayName.trim();
                const currentHandle = myStats?.handle || '';
                const currentDisplayName = myStats?.displayName || session.displayName;

                if (cleanHandle === currentHandle && cleanDisplayName === currentDisplayName) {
                  setProfileError(null);
                  setEditing(false);
                  return;
                }

                setProfileError(null);
                submittingRef.current = true;
                setSubmitting(true);
                void onSaveProfile(editHandle, editDisplayName)
                  .then((res) => {
                    if (res.ok) {
                      setProfileError(null);
                      setEditing(false);
                    } else if (res.error) {
                      setProfileError(res.error);
                    }
                  })
                  .finally(() => {
                    submittingRef.current = false;
                    setSubmitting(false);
                  });
              }}
            >
              <div className="social-input-row">
                <input
                  type="text"
                  className="social-input modal-input"
                  placeholder="handle (3-24 chars)"
                  aria-label="New handle"
                  disabled={isSubmitting}
                  value={editHandle}
                  onChange={(e) => {
                    setEditHandle(e.target.value);
                    setProfileError(null);
                  }}
                />
                <input
                  type="text"
                  className="social-input modal-input"
                  placeholder="Display name"
                  aria-label="New display name"
                  disabled={isSubmitting}
                  value={editDisplayName}
                  onChange={(e) => {
                    setEditDisplayName(e.target.value);
                    setProfileError(null);
                  }}
                />
              </div>

              {profileError && <div className="auth-inline-error">{profileError}</div>}

              {isSubmitting && (
                <div
                  className="auth-progress-wrap"
                  role="progressbar"
                  aria-busy="true"
                  aria-label="Saving profile"
                >
                  <div className="auth-progress-track">
                    <div className="auth-progress-bar" />
                  </div>
                  <span className="auth-progress-label">Saving profile…</span>
                </div>
              )}

              <div className="account-form-footer" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="stats-mini-btn"
                  disabled={isSubmitting}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary modal-submit-btn" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving…' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
