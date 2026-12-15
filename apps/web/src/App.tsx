import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountBar } from './components/AccountBar';
import { AudioControls } from './components/AudioControls';
import { DeathIllustration } from './components/DeathIllustration';
import { IntroSlideshow } from './components/IntroSlideshow';
import { FloatingHudBar, LiveRunPanel } from './components/LiveHud';
import { RecordPanel } from './components/RecordPanel';
import { SocialPanel } from './components/SocialPanel';
import { soundFx } from './game/audio';
import {
  ApiRequestError,
  loadDevSession,
  markRunClaimed,
  saveDevSession,
  startRunSession,
  submitRunToApi,
  type DevAuthSession,
} from './game/apiClient';
import { useSocialState } from './game/useSocialState';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CAUSE_LABELS,
  MAX_MOBILE_CANVAS_HEIGHT,
} from './game/constants';
import { DiggerGameEngine } from './game/engine';
import {
  attachGuestRunToken,
  clearGuestProfile,
  cloudStatsToRecordProfile,
  loadControlMode,
  loadGuestProfile,
} from './game/storage';
import type {
  AudioSettings,
  ControlMode,
  GuestProfile,
  HudSnapshot,
} from './game/types';

type SidebarTab = 'record' | 'ranks' | 'friends' | 'controls';

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  depthMeters: 0,
  score: 0,
  combo: 1,
  maxCombo: 1,
  durationSeconds: 0,
  suspicion: 0,
  heatDistanceMeters: 3,
  stratum: 'topsoil',
  stratumLabel: 'Graveyard Loam',
  sharpEdgeTimer: 0,
  flareBlindTimer: 0,
  storedFlares: 0,
  moonshineTimer: 0,
  moonshineGrace: false,
  extraLives: 1,
  lifeLostFreezeTimer: 0,
  turboDigTimer: 0,
  nauseaTimer: 0,
  enlightenedStreakSeconds: 0,
  longestEnlightenedSeconds: 0,
  enlightenedActive: false,
  enlightenedChain: 0,
  hangoverTimer: 0,
  pukeTimer: 0,
  flinchTimer: 0,
  tarBlindTimer: 0,
  shockTimer: 0,
  goldRushCharge: 0,
  goldRushTimer: 0,
  nearEscapeHatch: false,
  checkpointsReached: 0,
  obstaclesCleared: 0,
  coffinsSmashed: 0,
  lastRun: null,
  introBeat: 0,
  muted: soundFx.isMuted(),
  mobAlerted: false,
  controlMode: 'keyboard',
};

function detectMobileTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const touchNarrow =
    typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth <= 900;
  return coarse || touchNarrow;
}

function useIsMobileTouch(): boolean {
  const [isMobile, setIsMobile] = useState(detectMobileTouch);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: none) and (pointer: coarse)')
        : null;
    const sync = () => setIsMobile(detectMobileTouch());
    sync();
    mq?.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mq?.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return isMobile;
}

function computeStageCanvasHeight(isMobile: boolean): number {
  if (!isMobile || typeof window === 'undefined') return CANVAS_HEIGHT;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (h <= w) return CANVAS_HEIGHT;
  const stageW = Math.min(CANVAS_WIDTH, Math.max(240, w - 8));
  const availH = Math.max(320, h - 76);
  const target = Math.round((CANVAS_WIDTH * availH) / stageW);
  return Math.max(CANVAS_HEIGHT, Math.min(MAX_MOBILE_CANVAS_HEIGHT, target));
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DiggerGameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    controlMode: loadControlMode(),
  }));
  const liveHudRef = useRef<HudSnapshot>(hud);
  const hudListenersRef = useRef(new Set<() => void>());
  const subscribeHud = useCallback((listener: () => void) => {
    hudListenersRef.current.add(listener);
    return () => {
      hudListenersRef.current.delete(listener);
    };
  }, []);
  const getLiveHud = useCallback(() => liveHudRef.current, []);

  const [guest, setGuest] = useState<GuestProfile>(() => loadGuestProfile());
  const [devSession, setDevSession] = useState<DevAuthSession | null>(() => loadDevSession());
  const devSessionRef = useRef<DevAuthSession | null>(devSession);
  devSessionRef.current = devSession;
  const [socialSyncVersion, setSocialSyncVersion] = useState(0);
  const [inFlightSubmitIds, setInFlightSubmitIds] = useState<string[]>([]);
  const [runSyncNote, setRunSyncNote] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('record');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => soundFx.getSettings());
  const isMobileTouch = useIsMobileTouch();
  const [stageCanvasHeight, setStageCanvasHeight] = useState<number>(() =>
    computeStageCanvasHeight(
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: none) and (pointer: coarse)').matches
        : false
    )
  );
  const mobilePlayLocked =
    isMobileTouch &&
    (hud.phase === 'playing' || hud.phase === 'dying' || hud.phase === 'intro');

  useEffect(() => {
    const syncViewport = () => {
      const nextH = computeStageCanvasHeight(isMobileTouch);
      setStageCanvasHeight(nextH);
      engineRef.current?.setViewportHeight(nextH);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, [isMobileTouch]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('mobile-play-locked', mobilePlayLocked);
    document.documentElement.classList.toggle('mobile-play-locked', mobilePlayLocked);
    return () => {
      document.body.classList.remove('mobile-play-locked');
      document.documentElement.classList.remove('mobile-play-locked');
    };
  }, [mobilePlayLocked]);

  const handleSessionChange = useCallback((next: DevAuthSession | null) => {
    saveDevSession(next);
    setDevSession(next);
    setSocialSyncVersion((v) => v + 1);
  }, []);

  const handleAudioChange = useCallback((next: AudioSettings) => {
    setAudioSettings(next);
    engineRef.current?.syncAudioHud();
  }, []);

  useEffect(() => {
    setAudioSettings(soundFx.getSettings());
  }, [hud.muted]);

  const social = useSocialState(
    devSession,
    handleSessionChange,
    guest.latestClaimableRun,
    socialSyncVersion,
    guest.recentRuns,
    inFlightSubmitIds
  );

  const isCloudRecord = Boolean(devSession && social.myStats);
  const activeRecord = useMemo(
    () => (devSession && social.myStats ? cloudStatsToRecordProfile(social.myStats) : guest),
    [devSession, social.myStats, guest]
  );

  useEffect(() => {
    engineRef.current?.setBestDepthBaseline(activeRecord.bestDepth);
  }, [activeRecord.bestDepth]);

  const accountBarNode = (
    <AccountBar
      apiConfigured={social.apiConfigured}
      apiOnline={social.apiOnline}
      session={devSession}
      myStats={social.myStats}
      friendCode={social.friendCode}
      latestClaimableRun={guest.latestClaimableRun}
      canClaimLatest={social.canClaimLatest}
      busy={social.busy}
      statusMsg={social.statusMsg}
      authModalOpen={authModalOpen}
      onAuthModalOpenChange={setAuthModalOpen}
      onRefresh={social.refreshAll}
      onSignIn={social.signIn}
      onSignUp={social.signUp}
      onSignOut={social.signOut}
      onSaveProfile={social.saveProfile}
    />
  );

  const pendingRunStartRef = useRef<{ runId: string; promise: Promise<string | undefined> } | null>(
    null
  );

  useEffect(() => {
    const engine = new DiggerGameEngine(
      (nextHud) => {
        liveHudRef.current = nextHud;
        for (const listener of hudListenersRef.current) {
          listener();
        }
        setHud((prev) => {
          const shellChanged =
            prev.phase !== nextHud.phase ||
            prev.introBeat !== nextHud.introBeat ||
            prev.controlMode !== nextHud.controlMode ||
            prev.muted !== nextHud.muted ||
            prev.lastRun !== nextHud.lastRun ||
            (nextHud.phase === 'paused' &&
              (prev.depthMeters !== nextHud.depthMeters || prev.score !== nextHud.score));
          return shellChanged ? nextHud : prev;
        });
      },
      (run) => {
        setInFlightSubmitIds((prev) => (prev.includes(run.id) ? prev : [...prev, run.id]));
        setGuest(loadGuestProfile());
        const activeSession = devSessionRef.current;
        setRunSyncNote('Syncing run...');
        void (async () => {
          let payload = run;
          if (!payload.runToken && pendingRunStartRef.current?.runId === run.id) {
            const resolvedToken = await pendingRunStartRef.current.promise;
            if (resolvedToken) {
              payload = { ...run, runToken: resolvedToken };
              attachGuestRunToken(run.id, resolvedToken);
              setGuest(loadGuestProfile());
            }
          }
          return submitRunToApi(payload, activeSession);
        })()
          .then(() => {
            if (activeSession) {
              markRunClaimed(run.id);
              setRunSyncNote(`Synced to leaderboard as ${activeSession.displayName}.`);
            } else {
              setRunSyncNote(
                'Posted to Global Leaderboard — sign in or create an account to save it automatically.'
              );
            }
            setSocialSyncVersion((v) => v + 1);
          })
          .catch((err) => {
            if (err instanceof ApiRequestError && err.status === 422) {
              setRunSyncNote('Saved locally (run rejected by API plausibility check).');
            } else if (err instanceof ApiRequestError && err.status === 429) {
              setRunSyncNote('Saved locally (rate limit reached — try again shortly).');
            } else {
              setRunSyncNote('Saved locally as guest (API offline).');
            }
          })
          .finally(() => {
            setInFlightSubmitIds((prev) => prev.filter((id) => id !== run.id));
          });
      },
      (runId) => {
        const promise = startRunSession(runId, devSessionRef.current)
          .then((res) => {
            engineRef.current?.attachRunToken(runId, res.runToken);
            attachGuestRunToken(runId, res.runToken);
            return res.runToken;
          })
          .catch(() => undefined);
        pendingRunStartRef.current = { runId, promise };
      }
    );
    engineRef.current = engine;

    if (canvasRef.current) {
      engine.setViewportHeight(computeStageCanvasHeight(isMobileTouch));
      engine.attachCanvas(canvasRef.current);
    }

    return () => {
      engine.detach();
      engineRef.current = null;
    };
    // Engine mounts once; resize updates are handled by the dedicated viewport effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (authModalOpen || isTextInputTarget(e.target)) return;
      const engine = engineRef.current;
      if (!engine) return;
      soundFx.unlock();

      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        e.preventDefault();
      }

      if (hud.phase === 'intro') {
        if (key === 'escape') {
          if (!e.repeat) engine.skipIntroToPlay();
          return;
        }
        if (key === 'arrowleft') {
          if (!e.repeat) engine.prevIntroBeat();
          return;
        }
        if (key === 'enter' || key === ' ' || key === 'arrowright') {
          if (key === 'enter') e.preventDefault();
          if (!e.repeat) engine.advanceIntroOrStart();
          return;
        }
      }

      if (key === 'p' || key === 'escape') {
        if (!e.repeat) engine.togglePause();
        return;
      }

      if (key === 'm') {
        if (!e.repeat) engine.toggleMute();
        return;
      }

      if (hud.phase === 'title' && (key === 'enter' || key === ' ')) {
        if (key === 'enter') e.preventDefault();
        if (!e.repeat) engine.startIntro();
        return;
      }

      if (hud.phase === 'dying' && (key === 'enter' || key === 'r' || key === ' ')) {
        if (key === 'enter') e.preventDefault();
        if (!e.repeat) engine.skipDeathToGameOver();
        return;
      }

      if (hud.phase === 'gameover' && (key === 'enter' || key === 'r' || key === ' ')) {
        if (key === 'enter') e.preventDefault();
        if (!e.repeat) engine.skipIntroToPlay();
        return;
      }

      if (key === 'a' || key === 'arrowleft') engine.setControl('left', true);
      if (key === 'd' || key === 'arrowright') engine.setControl('right', true);
      if (key === 's' || key === 'arrowdown') engine.setControl('down', true);
      if (key === 'w' || key === 'arrowup') engine.setControl('up', true);
      if (key === ' ') {
        if (!e.repeat) engine.triggerFlare();
      }
      if (key === 'e') engine.setControl('escape', true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (authModalOpen || isTextInputTarget(e.target)) return;
      const engine = engineRef.current;
      if (!engine) return;
      const key = e.key.toLowerCase();

      if (key === 'a' || key === 'arrowleft') engine.setControl('left', false);
      if (key === 'd' || key === 'arrowright') engine.setControl('right', false);
      if (key === 's' || key === 'arrowdown') engine.setControl('down', false);
      if (key === 'w' || key === 'arrowup') engine.setControl('up', false);
      if (key === 'e') engine.setControl('escape', false);
    };

    const onBlur = () => engineRef.current?.resetControls();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        soundFx.unlock();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hud.phase, authModalOpen]);

  const bindTouch = (control: 'left' | 'right' | 'down' | 'up' | 'powerDig' | 'escape') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      soundFx.unlock();
      engineRef.current?.setControl(control, true);
    },
    onPointerUp: () => engineRef.current?.setControl(control, false),
    onPointerLeave: () => engineRef.current?.setControl(control, false),
    onPointerCancel: () => engineRef.current?.setControl(control, false),
  });

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * (e.currentTarget.width || CANVAS_WIDTH),
      y: ((e.clientY - rect.top) / rect.height) * (e.currentTarget.height || stageCanvasHeight),
    };
  };

  const selectControlMode = (mode: ControlMode, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    engineRef.current?.setControlMode(mode);
  };

  const renderControlModeToggle = (compact = false) =>
    isMobileTouch ? null : (
      <div
        className="mode-toggle"
        role="group"
        aria-label="Control mode"
        style={compact ? { marginTop: 14, marginBottom: 4 } : undefined}
      >
        <button
          type="button"
          className={`mode-toggle-btn ${hud.controlMode === 'keyboard' ? 'active' : ''}`}
          aria-pressed={hud.controlMode === 'keyboard'}
          onClick={(e) => selectControlMode('keyboard', e)}
        >
          Keyboard Only
        </button>
        <button
          type="button"
          className={`mode-toggle-btn ${hud.controlMode === 'mouse_keyboard' ? 'active' : ''}`}
          aria-pressed={hud.controlMode === 'mouse_keyboard'}
          onClick={(e) => selectControlMode('mouse_keyboard', e)}
        >
          Mouse + Keys
        </button>
      </div>
    );

  const endMeta = hud.lastRun ? CAUSE_LABELS[hud.lastRun.causeOfEnd] : null;

  return (
    <div className={`app-shell ${isMobileTouch ? 'is-mobile-touch' : ''} ${mobilePlayLocked ? 'mobile-play-locked' : ''}`}>
      <header className="top-bar">
        <div className="top-brand">
          <span className="top-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M14.5 3.5 20.5 9.5 18.8 11.2 12.8 5.2 14.5 3.5ZM13.5 8.5 5 17l-1.5 3.5L7 19l8.5-8.5-2-2Z"
                fill="currentColor"
              />
            </svg>
          </span>
          <div className="top-brand-text">
            <span className="top-brand-title">DIGGER RICK</span>
            <span className="top-brand-sub">Grave Escape</span>
          </div>
        </div>

        <div className="top-bar-actions">
          <AudioControls settings={audioSettings} onChange={handleAudioChange} mode="header" />
          {accountBarNode}
        </div>
      </header>

      <div className="game-layout">
        <div className="stage-column">
          <div
            className="stage-wrap"
            style={
              isMobileTouch && stageCanvasHeight > CANVAS_HEIGHT
                ? {
                    aspectRatio: `${CANVAS_WIDTH} / ${stageCanvasHeight}`,
                    maxWidth: `min(560px, calc((100dvh - 76px) * ${CANVAS_WIDTH} / ${stageCanvasHeight}))`,
                  }
                : undefined
            }
          >
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={stageCanvasHeight}
            className={`game-canvas ${
              hud.controlMode === 'keyboard' || isMobileTouch ? 'keyboard-only' : ''
            }`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              soundFx.unlock();
              if (hud.phase !== 'playing') return;
              const { x, y } = toCanvasCoords(e);
              if (e.pointerType === 'touch') {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                engineRef.current?.startTouchDrag(e.pointerId, x, y);
                return;
              }
              if (hud.controlMode === 'keyboard') return;
              const isPower = e.button === 2;
              engineRef.current?.setPointerState(x, y, !isPower, isPower);
            }}
            onPointerMove={(e) => {
              if (hud.phase !== 'playing') return;
              const { x, y } = toCanvasCoords(e);
              if (e.pointerType === 'touch') {
                engineRef.current?.moveTouchDrag(e.pointerId, x, y);
                return;
              }
              if (hud.controlMode === 'keyboard') return;
              engineRef.current?.updatePointerPosition(x, y);
            }}
            onPointerUp={(e) => {
              if (e.pointerType === 'touch') {
                engineRef.current?.endTouchDrag(e.pointerId);
                return;
              }
              engineRef.current?.releasePointer();
            }}
            onPointerCancel={(e) => {
              if (e.pointerType === 'touch') {
                engineRef.current?.endTouchDrag(e.pointerId);
                return;
              }
              engineRef.current?.releasePointer();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'touch') return;
              engineRef.current?.clearPointer();
            }}
          />

          {/* Top Floating HUD */}
          <FloatingHudBar
            subscribe={subscribeHud}
            getSnapshot={getLiveHud}
            isMobile={isMobileTouch}
            onEscape={() => engineRef.current?.triggerEscape()}
            onThrowFlare={() => engineRef.current?.triggerFlare()}
            onToggleControlMode={() => engineRef.current?.toggleControlMode()}
            onToggleMute={() => engineRef.current?.toggleMute()}
            onTogglePause={() => engineRef.current?.togglePause()}
          />

          {/* Title Overlay */}
          {hud.phase === 'title' && (
            <div className="overlay-backdrop">
              <div className="noir-card">
                <span className="title-badge">Midnight Graveyard Shift</span>
                <h1 className="noir-title">DIGGER RICK</h1>
                <p className="noir-subtitle">
                  Wrong place. Wrong night. The mob handed you a shovel and told you to dig your
                  own grave, so dig straight through to freedom.
                </p>

                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => engineRef.current?.startIntro()}
                  >
                    Start Digging
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => engineRef.current?.skipIntroToPlay()}
                  >
                    Instant Drop
                  </button>
                </div>

                {renderControlModeToggle(true)}

                <p className="guest-note">
                  Guest-first mode: zero login required. Personal bests saved locally.
                </p>
              </div>
            </div>
          )}

          {/* Noir Intro Cinematic Slideshow */}
          {hud.phase === 'intro' && (
            <IntroSlideshow
              beat={hud.introBeat}
              isMobile={isMobileTouch}
              onPrev={() => engineRef.current?.prevIntroBeat()}
              onNext={() => engineRef.current?.advanceIntroOrStart()}
              onSelect={(idx) => engineRef.current?.setIntroBeat(idx)}
              onSkip={() => engineRef.current?.skipIntroToPlay()}
            />
          )}

          {/* Pause Overlay */}
          {hud.phase === 'paused' && (
            <div className="overlay-backdrop">
              <div className="noir-card">
                <span className="title-badge">Paused</span>
                <h2 className="noir-title" style={{ fontSize: 26 }}>
                  Catch Your Breath
                </h2>
                <p className="noir-subtitle">
                  Current depth: <strong>{hud.depthMeters}m</strong> • Score:{' '}
                  <strong>{hud.score.toLocaleString()}</strong>
                </p>
                {renderControlModeToggle()}
                <div style={{ marginBottom: 14, textAlign: 'left' }}>
                  <AudioControls settings={audioSettings} onChange={handleAudioChange} compact />
                </div>
                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => engineRef.current?.togglePause()}
                  >
                    {isMobileTouch ? 'Resume' : 'Resume [P]'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => engineRef.current?.skipIntroToPlay()}
                  >
                    Restart Run
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Game Over / Escape Summary Overlay */}
          {hud.phase === 'gameover' && hud.lastRun && endMeta && (
            <div className="overlay-backdrop overlay-gameover">
              <div className="noir-card noir-gameover-card">
                <span
                  className="title-badge"
                  style={
                    hud.lastRun.escaped
                      ? {
                          color: '#34d399',
                          borderColor: 'rgba(52, 211, 153, 0.5)',
                          background: 'rgba(16, 185, 129, 0.16)',
                        }
                      : {
                          color: '#f87171',
                          borderColor: 'rgba(248, 113, 113, 0.45)',
                          background: 'rgba(239, 68, 68, 0.14)',
                        }
                  }
                >
                  {hud.lastRun.escaped ? 'Escaped Alive • 1.25x Score' : 'Run Ended'}
                </span>
                <DeathIllustration cause={hud.lastRun.causeOfEnd} />
                <h2 className="noir-title noir-gameover-title">{endMeta.title}</h2>
                <p className="noir-subtitle noir-gameover-quip">
                  {hud.lastRun.endQuip ?? endMeta.quips[0]}
                </p>

                <div className="stat-grid noir-gameover-stats">
                  <div className="stat-box noir-gameover-stat-3">
                    <div className="stat-label">Depth</div>
                    <div className="stat-value">{hud.lastRun.depthMeters}m</div>
                  </div>
                  <div className="stat-box noir-gameover-stat-3">
                    <div className="stat-label">Score</div>
                    <div className="stat-value">{hud.lastRun.score.toLocaleString()}</div>
                  </div>
                  <div className="stat-box noir-gameover-stat-3">
                    <div className="stat-label">Time</div>
                    <div className="stat-value">{hud.lastRun.durationSeconds}s</div>
                  </div>
                  <div className="stat-box noir-gameover-stat-2">
                    <div className="stat-label">Cleared / Coffins</div>
                    <div className="stat-value">
                      {hud.lastRun.obstaclesCleared} / {hud.lastRun.coffinsSmashed}
                    </div>
                  </div>
                  <div className="stat-box noir-gameover-stat-2">
                    <div className="stat-label">Enlightened Streak</div>
                    <div className="stat-value" style={{ color: '#f472b6' }}>
                      {(hud.lastRun.longestEnlightenedSeconds ?? 0).toFixed(1)}s
                    </div>
                  </div>
                </div>

                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => engineRef.current?.skipIntroToPlay()}
                  >
                    {isMobileTouch ? 'Dig Again' : 'Dig Again [R]'}
                  </button>
                </div>

                <p className="guest-note noir-gameover-note">
                  {runSyncNote ?? 'Saved locally to guest record.'}
                </p>
              </div>
            </div>
          )}
          </div>

          {/* Mobile Touch Action Bar pinned directly under the canvas so thumbs never hit the sidebar */}
          <div className={`touch-controls ${isMobileTouch ? 'mobile-visible' : ''}`}>
            <span className="touch-hint">Drag to dig • Drag up to hop</span>
            <div className="touch-group">
              {hud.nearEscapeHatch && hud.phase === 'playing' && (
                <button
                  className="touch-btn"
                  style={{ background: '#059669', borderColor: '#34d399', color: '#ecfdf5' }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    engineRef.current?.triggerEscape();
                  }}
                >
                  Escape (1.25x)
                </button>
              )}
              <button className="touch-btn" {...bindTouch('up')}>
                Hop
              </button>
              <button
                className="touch-btn"
                style={{
                  background: hud.storedFlares > 0 ? '#9a3412' : '#161d2b',
                  borderColor: hud.storedFlares > 0 ? '#fb923c' : '#334155',
                }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.triggerFlare();
                }}
              >
                Flare ({hud.storedFlares})
              </button>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Live Telemetry + Tabbed Dossier (Record, Ranks, Friends, Controls) */}
        <aside className="sidebar">
          {(!isMobileTouch || hud.phase === 'paused') && (
            <LiveRunPanel
              subscribe={subscribeHud}
              getSnapshot={getLiveHud}
              bestDepth={activeRecord.bestDepth}
              bestScore={activeRecord.bestScore}
            />
          )}

          <section
            className="panel sidebar-deck"
            aria-label="Player records, leaderboards, friends, and controls"
          >
            <div className="deck-tabs" role="tablist" aria-label="Dossier and controls tabs">
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'record'}
                className={`deck-tab-btn ${sidebarTab === 'record' ? 'active' : ''}`}
                onClick={() => setSidebarTab('record')}
              >
                Record
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'ranks'}
                className={`deck-tab-btn ${sidebarTab === 'ranks' ? 'active' : ''}`}
                onClick={() => setSidebarTab('ranks')}
              >
                Ranks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'friends'}
                className={`deck-tab-btn ${sidebarTab === 'friends' ? 'active' : ''}`}
                onClick={() => setSidebarTab('friends')}
              >
                Friends{social.incomingFriendCount > 0 ? ` (${social.incomingFriendCount})` : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'controls'}
                className={`deck-tab-btn ${sidebarTab === 'controls' ? 'active' : ''}`}
                onClick={() => setSidebarTab('controls')}
              >
                Controls
              </button>
            </div>

            <div className="deck-body">
              {sidebarTab === 'record' && (
                <RecordPanel
                  record={activeRecord}
                  isCloudRecord={isCloudRecord}
                  cloudHandle={social.myStats?.handle}
                  hasMoreRuns={social.hasMoreCloudRuns}
                  loadingMoreRuns={social.loadingMoreRuns}
                  onLoadMoreRuns={social.loadMoreRuns}
                  onResetGuest={() => setGuest(clearGuestProfile())}
                />
              )}

              {(sidebarTab === 'ranks' || sidebarTab === 'friends') && (
                <SocialPanel
                  section={sidebarTab === 'friends' ? 'friends' : 'ranks'}
                  apiConfigured={social.apiConfigured}
                  apiOnline={social.apiOnline}
                  session={devSession}
                  scope={social.scope}
                  leaderboard={social.leaderboard}
                  friendsData={social.friendsData}
                  selectedFriendStats={social.selectedFriendStats}
                  friendCode={social.friendCode}
                  busy={social.busy}
                  onRefresh={social.refreshAll}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onScopeChange={social.setScope}
                  onInviteFriend={social.inviteFriend}
                  onAcceptInvite={social.acceptInvite}
                  onDeclineInvite={social.declineInvite}
                  onRemoveFriend={social.unfriend}
                  onToggleFriendStats={social.toggleFriendStats}
                />
              )}

              {sidebarTab === 'controls' && (
                <div className="controls-tab-body">
                  {renderControlModeToggle()}
                  {isMobileTouch ? (
                    <>
                      <p className="mode-hint">
                        Tap and drag anywhere on the cavern to steer Rick and dig in any direction.
                      </p>
                      <div className="controls-list">
                        <span>
                          <kbd>Tap + Drag</kbd>
                        </span>
                        <span>Move &amp; dig 360° in dragged direction</span>

                        <span>
                          <kbd>Drag Up / Hop</kbd>
                        </span>
                        <span>Hop over pipes &amp; crypt gaps</span>

                        <span>
                          <kbd>Flare</kbd>
                        </span>
                        <span>Throw stored flare (max 2; blinds mobsters)</span>

                        <span>
                          <kbd>Escape</kbd>
                        </span>
                        <span>200m+ Room: Escape (1.25x Score) OR take Item</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="mode-hint">
                        {hud.controlMode === 'keyboard'
                          ? 'Trackpad & mouse input disabled on the game canvas.'
                          : 'Aim & dig freely with mouse, or switch to Keyboard Only for trackpads.'}
                      </p>
                      <div className="controls-list">
                        {hud.controlMode === 'mouse_keyboard' ? (
                          <>
                            <span>
                              <kbd>Hold Click</kbd>
                            </span>
                            <span>Aim &amp; dig (8-way / diagonal)</span>

                            <span>
                              <kbd>Right-Click</kbd>
                            </span>
                            <span>Dig in place</span>
                          </>
                        ) : (
                          <>
                            <span>
                              <kbd>S</kbd> + <kbd>A</kbd>/<kbd>D</kbd>
                            </span>
                            <span>Dig diagonally down-left / down-right</span>
                          </>
                        )}

                        <span>
                          <kbd>Space</kbd>
                        </span>
                        <span>Throw stored flare (max 2; blinds mobsters)</span>

                        <span>
                          <kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd>
                        </span>
                        <span>Move &amp; dig sideways</span>

                        <span>
                          <kbd>S</kbd> / <kbd>↓</kbd>
                        </span>
                        <span>Dig straight down</span>

                        <span>
                          <kbd>W</kbd> / <kbd>↑</kbd>
                        </span>
                        <span>Hop over pipes &amp; crypt gaps</span>

                        <span>
                          <kbd>E</kbd>
                        </span>
                        <span>200m+ Room: Escape (1.25x Score) OR take Item</span>

                        <span>
                          <kbd>P</kbd> / <kbd>M</kbd>
                        </span>
                        <span>Pause / Mute audio</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
