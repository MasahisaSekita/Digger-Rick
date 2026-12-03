import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DeathIllustration } from './components/DeathIllustration';
import { FloatingHudBar, LiveRunPanel } from './components/LiveHud';
import { CANVAS_HEIGHT, CANVAS_WIDTH, CAUSE_LABELS } from './game/constants';
import { DiggerGameEngine } from './game/engine';
import {
  DEATH_CAUSE_META,
  ZONE_META,
  clearGuestProfile,
  formatPlaytestSummary,
  loadControlMode,
  loadGuestProfile,
} from './game/storage';
import type { CauseOfEnd, ControlMode, GuestProfile, HudSnapshot } from './game/types';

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
  muted: false,
  mobAlerted: false,
  controlMode: 'keyboard',
};

function useIsMobileTouch(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(hover: none) and (pointer: coarse)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: none) and (pointer: coarse)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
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
  const [copiedStats, setCopiedStats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statsTab, setStatsTab] = useState<'cause' | 'zone'>('cause');
  const [expandedStatKey, setExpandedStatKey] = useState<string | null>(null);
  const isMobileTouch = useIsMobileTouch();

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const handleCopyStats = async () => {
    const summary = formatPlaytestSummary(guest);
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedStats(true);
      window.setTimeout(() => setCopiedStats(false), 1800);
    } catch {
      window.prompt('Copy your playtest stats:', summary);
    }
  };

  const handleResetStats = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setGuest(clearGuestProfile());
    setConfirmReset(false);
  };

  const shortCauseTag = (cause: CauseOfEnd): { label: string; color: string } => {
    if (cause === 'escaped') return { label: 'Escaped', color: '#34d399' };
    const found = DEATH_CAUSE_META.find((m) => m.cause === cause);
    return found
      ? { label: found.shortLabel, color: found.color }
      : { label: cause, color: '#94a3b8' };
  };

  const totalDeaths = useMemo(
    () =>
      DEATH_CAUSE_META.reduce((sum, item) => sum + (guest.causeCounts[item.cause] ?? 0), 0),
    [guest]
  );
  const sortedDeathStats = useMemo(
    () =>
      [...DEATH_CAUSE_META].sort(
        (a, b) => (guest.causeCounts[b.cause] ?? 0) - (guest.causeCounts[a.cause] ?? 0)
      ),
    [guest]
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
      () => setGuest(loadGuestProfile())
    );
    engineRef.current = engine;

    if (canvasRef.current) {
      engine.attachCanvas(canvasRef.current);
    }

    return () => {
      engine.detach();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        e.preventDefault();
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

      if (hud.phase === 'intro' && (key === 'enter' || key === ' ')) {
        if (key === 'enter') e.preventDefault();
        if (!e.repeat) engine.advanceIntroOrStart();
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

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [hud.phase]);

  const bindTouch = (control: 'left' | 'right' | 'down' | 'up' | 'powerDig' | 'escape') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      engineRef.current?.setControl(control, true);
    },
    onPointerUp: () => engineRef.current?.setControl(control, false),
    onPointerLeave: () => engineRef.current?.setControl(control, false),
    onPointerCancel: () => engineRef.current?.setControl(control, false),
  });

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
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
    <div className="app-shell">
      <div className="game-layout">
        <div className="stage-wrap">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className={`game-canvas ${
              hud.controlMode === 'keyboard' || isMobileTouch ? 'keyboard-only' : ''
            }`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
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
                  own grave—so dig straight through to freedom.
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

          {/* Quick Noir Intro Overlay */}
          {hud.phase === 'intro' && (
            <div className="overlay-backdrop">
              <div className="noir-card">
                <span className="title-badge">11:48 PM • St. Jude&apos;s Cemetery</span>
                {hud.introBeat === 0 ? (
                  <div className="speech-box">
                    <span className="speech-speaker">Mob Enforcer (Flashlight)</span>
                    &ldquo;Saw too much, gramps. Keep diggin&apos;—six feet oughta cover it. Try
                    anything funny and you&apos;re Swiss cheese.&rdquo;
                  </div>
                ) : (
                  <div className="speech-box">
                    <span className="speech-speaker">Digger Rick</span>
                    &ldquo;Six feet? Amateur hour. Thirty years on this dirt, I know every root,
                    coffin, and forgotten drain tunnel underneath.&rdquo;
                  </div>
                )}

                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => engineRef.current?.advanceIntroOrStart()}
                  >
                    {hud.introBeat === 0 ? 'Next [Space]' : 'Drop In! [Space]'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => engineRef.current?.skipIntroToPlay()}
                  >
                    Skip
                  </button>
                </div>
              </div>
            </div>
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
                <div className="btn-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => engineRef.current?.togglePause()}
                  >
                    Resume [P]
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
            <div className="overlay-backdrop">
              <div className="noir-card">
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
                  {hud.lastRun.escaped ? 'Escaped Alive' : 'Run Ended'}
                </span>
                <DeathIllustration cause={hud.lastRun.causeOfEnd} />
                <h2 className="noir-title" style={{ fontSize: 24 }}>
                  {endMeta.title}
                </h2>
                <p className="noir-subtitle" style={{ fontStyle: 'italic' }}>
                  {hud.lastRun.endQuip ?? endMeta.quips[0]}
                </p>

                <div className="stat-grid" style={{ marginBottom: 16 }}>
                  <div className="stat-box">
                    <div className="stat-label">Depth</div>
                    <div className="stat-value">{hud.lastRun.depthMeters}m</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Score</div>
                    <div className="stat-value">{hud.lastRun.score.toLocaleString()}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Time</div>
                    <div className="stat-value">{hud.lastRun.durationSeconds}s</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Cleared / Coffins</div>
                    <div className="stat-value">
                      {hud.lastRun.obstaclesCleared} / {hud.lastRun.coffinsSmashed}
                    </div>
                  </div>
                  <div className="stat-box" style={{ gridColumn: '1 / -1' }}>
                    <div className="stat-label">Longest Enlightened Streak</div>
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
                    Dig Again [R]
                  </button>
                </div>

                <p className="guest-note">
                  Saved to local guest record. Account login &amp; global leaderboards arrive in
                  Phase 2.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Live Telemetry, Controls & Guest Stats */}
        <aside className="sidebar">
          <LiveRunPanel subscribe={subscribeHud} getSnapshot={getLiveHud} />

          <div className="panel">
            <h3 className="panel-heading">Controls</h3>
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
                  <span>Exit at Escape Hatch (200m, 400m...)</span>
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
                  <span>Take Escape Hatch (at 200m, 400m...)</span>

                  <span>
                    <kbd>P</kbd> / <kbd>M</kbd>
                  </span>
                  <span>Pause / Mute audio</span>
                </div>
              </>
            )}
          </div>

          <div className="panel">
            <h3 className="panel-heading">
              <span>Guest Record</span>
              <span style={{ color: '#64748b', fontSize: 11 }}>
                {guest.totalRuns} runs • {guest.totalEscapes} escapes
              </span>
            </h3>

            <div className="stat-grid" style={{ marginBottom: 12 }}>
              <div className="stat-box">
                <div className="stat-label">Best Depth</div>
                <div className="stat-value" style={{ color: '#fbbf24' }}>
                  {guest.bestDepth}m
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Best Score</div>
                <div className="stat-value" style={{ color: '#34d399' }}>
                  {guest.bestScore.toLocaleString()}
                </div>
              </div>
              <div className="stat-box" style={{ gridColumn: '1 / -1' }}>
                <div className="stat-label">Best Enlightened Streak</div>
                <div className="stat-value" style={{ color: '#f472b6' }}>
                  {guest.bestEnlightenedSeconds.toFixed(1)}s
                </div>
              </div>
            </div>

            {guest.totalRuns > 0 && (
              <div className="death-breakdown">
                <div className="death-breakdown-header">
                  <span>Deaths ({totalDeaths})</span>
                  <div className="stats-action-row">
                    <button
                      type="button"
                      className="stats-mini-btn"
                      onClick={handleCopyStats}
                    >
                      {copiedStats ? 'Copied!' : 'Copy Stats'}
                    </button>
                    <button
                      type="button"
                      className={`stats-mini-btn ${confirmReset ? 'danger' : ''}`}
                      onClick={handleResetStats}
                    >
                      {confirmReset ? 'Confirm?' : 'Reset'}
                    </button>
                  </div>
                </div>

                <div className="stats-tab-row" role="tablist" aria-label="Death breakdown view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={statsTab === 'cause'}
                    className={`stats-tab-btn ${statsTab === 'cause' ? 'active' : ''}`}
                    onClick={() => setStatsTab('cause')}
                  >
                    By Cause
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={statsTab === 'zone'}
                    className={`stats-tab-btn ${statsTab === 'zone' ? 'active' : ''}`}
                    onClick={() => setStatsTab('zone')}
                  >
                    By Zone
                  </button>
                </div>

                {statsTab === 'cause'
                  ? sortedDeathStats.map((item) => {
                      const count = guest.causeCounts[item.cause] ?? 0;
                      const pct = totalDeaths > 0 ? Math.round((count / totalDeaths) * 100) : 0;
                      const avgDepth =
                        count > 0
                          ? Math.round((guest.depthByCause[item.cause] ?? 0) / count)
                          : null;
                      const entries = guest.deathLog.filter((e) => e.cause === item.cause);
                      const isExpanded = expandedStatKey === `cause:${item.cause}`;
                      const visibleEntries = isExpanded ? entries : entries.slice(0, 6);

                      return (
                        <div key={item.cause} className="death-stat-row">
                          <div className="death-stat-top">
                            <span style={{ color: count > 0 ? '#e2e8f0' : '#64748b' }}>
                              {item.label}
                            </span>
                            <span className="death-stat-nums">
                              <strong style={{ color: count > 0 ? item.color : '#64748b' }}>
                                {count}
                              </strong>{' '}
                              ({pct}%)
                              {avgDepth !== null && (
                                <span className="death-stat-avg"> • avg {avgDepth}m</span>
                              )}
                            </span>
                          </div>
                          <div className="death-stat-track">
                            <div
                              className="death-stat-bar"
                              style={{ width: `${pct}%`, background: item.color }}
                            />
                          </div>
                          {entries.length > 0 && (
                            <div className="death-height-chips">
                              {visibleEntries.map((entry, idx) => (
                                <span
                                  key={`${entry.playedAt}-${idx}`}
                                  className="death-height-chip"
                                  style={{ borderColor: `${item.color}55`, color: '#cbd5e1' }}
                                >
                                  {entry.depthMeters}m
                                </span>
                              ))}
                              {entries.length > 6 && (
                                <button
                                  type="button"
                                  className="death-height-more"
                                  onClick={() =>
                                    setExpandedStatKey(isExpanded ? null : `cause:${item.cause}`)
                                  }
                                >
                                  {isExpanded ? 'Less' : `+${entries.length - 6} more`}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  : ZONE_META.map((z) => {
                      const count = guest.deathsByZone[z.zone] ?? 0;
                      const pct = totalDeaths > 0 ? Math.round((count / totalDeaths) * 100) : 0;
                      const entries = guest.deathLog.filter((e) => e.stratum === z.zone);
                      const isExpanded = expandedStatKey === `zone:${z.zone}`;
                      const visibleEntries = isExpanded ? entries : entries.slice(0, 8);

                      return (
                        <div key={z.zone} className="death-stat-row">
                          <div className="death-stat-top">
                            <span style={{ color: count > 0 ? '#e2e8f0' : '#64748b' }}>
                              {z.label}{' '}
                              <span className="death-stat-avg">({z.rangeLabel})</span>
                            </span>
                            <span className="death-stat-nums">
                              <strong style={{ color: count > 0 ? z.color : '#64748b' }}>
                                {count}
                              </strong>{' '}
                              ({pct}%)
                            </span>
                          </div>
                          <div className="death-stat-track">
                            <div
                              className="death-stat-bar"
                              style={{ width: `${pct}%`, background: z.color }}
                            />
                          </div>
                          {entries.length > 0 && (
                            <div className="death-height-chips">
                              {visibleEntries.map((entry, idx) => {
                                const tag = shortCauseTag(entry.cause);
                                return (
                                  <span
                                    key={`${entry.playedAt}-${idx}`}
                                    className="death-height-chip"
                                    style={{ borderColor: `${tag.color}66` }}
                                    title={`${entry.depthMeters}m — ${tag.label}`}
                                  >
                                    <strong>{entry.depthMeters}m</strong>{' '}
                                    <span style={{ color: tag.color }}>{tag.label}</span>
                                  </span>
                                );
                              })}
                              {entries.length > 8 && (
                                <button
                                  type="button"
                                  className="death-height-more"
                                  onClick={() =>
                                    setExpandedStatKey(isExpanded ? null : `zone:${z.zone}`)
                                  }
                                >
                                  {isExpanded ? 'Less' : `+${entries.length - 8} more`}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
              </div>
            )}

            {guest.recentRuns.length > 0 ? (
              <div className="run-history">
                {guest.recentRuns.slice(0, 4).map((run) => {
                  const tag = shortCauseTag(run.causeOfEnd);
                  return (
                    <div key={run.id} className="run-row">
                      <span>
                        <strong>{run.depthMeters}m</strong>{' '}
                        <span style={{ color: tag.color, fontSize: 11 }}>
                          • {tag.label}
                        </span>
                      </span>
                      <span style={{ color: '#cbd5e1' }}>{run.score.toLocaleString()} pts</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="guest-note" style={{ marginTop: 0 }}>
                No runs recorded yet. Grab your shovel and dive in!
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Touch Action Bar (paired with tap-and-drag on the canvas) */}
      <div className={`touch-controls ${isMobileTouch ? 'mobile-visible' : ''}`}>
        <span className="touch-hint">Drag anywhere to move &amp; dig • Drag up to hop</span>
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
              Escape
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
  );
}
