import { useEffect, useRef, useState } from 'react';
import { DeathIllustration } from './components/DeathIllustration';
import { CANVAS_HEIGHT, CANVAS_WIDTH, CAUSE_LABELS, GOLD_RUSH_DURATION } from './game/constants';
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

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DiggerGameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    controlMode: loadControlMode(),
  }));
  const [guest, setGuest] = useState<GuestProfile>(() => loadGuestProfile());
  const [copiedStats, setCopiedStats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statsTab, setStatsTab] = useState<'cause' | 'zone'>('cause');
  const [expandedStatKey, setExpandedStatKey] = useState<string | null>(null);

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

  const totalDeaths = DEATH_CAUSE_META.reduce(
    (sum, item) => sum + (guest.causeCounts[item.cause] ?? 0),
    0
  );
  const sortedDeathStats = [...DEATH_CAUSE_META].sort(
    (a, b) => (guest.causeCounts[b.cause] ?? 0) - (guest.causeCounts[a.cause] ?? 0)
  );

  useEffect(() => {
    const engine = new DiggerGameEngine(
      (nextHud) => setHud(nextHud),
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
      if (key === ' ') engine.setControl('powerDig', true);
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
      if (key === ' ') engine.setControl('powerDig', false);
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

  const renderControlModeToggle = (compact = false) => (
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
            className={`game-canvas ${hud.controlMode === 'keyboard' ? 'keyboard-only' : ''}`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (hud.phase !== 'playing' || hud.controlMode === 'keyboard') return;
              const { x, y } = toCanvasCoords(e);
              const isPower = e.button === 2;
              engineRef.current?.setPointerState(x, y, !isPower, isPower);
            }}
            onPointerMove={(e) => {
              if (hud.phase !== 'playing' || hud.controlMode === 'keyboard') return;
              const { x, y } = toCanvasCoords(e);
              engineRef.current?.updatePointerPosition(x, y);
            }}
            onPointerUp={() => engineRef.current?.releasePointer()}
            onPointerCancel={() => engineRef.current?.releasePointer()}
            onPointerLeave={() => engineRef.current?.clearPointer()}
          />

          {/* Top Floating HUD */}
          {hud.phase !== 'title' && (
            <div className="hud-bar">
              <div className="hud-pill">
                <strong style={{ color: '#fbbf24' }}>{hud.depthMeters}m</strong>
                <span style={{ color: '#94a3b8', marginLeft: 8 }}>{hud.stratumLabel}</span>
              </div>

              <div className="hud-actions">
                {hud.nearEscapeHatch && hud.phase === 'playing' && (
                  <button
                    className="icon-btn"
                    style={{ background: '#059669', color: '#ecfdf5', borderColor: '#34d399' }}
                    onClick={() => engineRef.current?.triggerEscape()}
                  >
                    Escape [E]
                  </button>
                )}
                <button
                  className="icon-btn"
                  title="Switch between Mouse + Keyboard and Keyboard Only controls"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.toggleControlMode();
                  }}
                >
                  {hud.controlMode === 'keyboard' ? 'Keys Only' : 'Mouse+Keys'}
                </button>
                <button
                  className="icon-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.toggleMute();
                  }}
                >
                  {hud.muted ? 'Unmute' : 'Sound'}
                </button>
                {(hud.phase === 'playing' || hud.phase === 'paused') && (
                  <button
                    className="icon-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engineRef.current?.togglePause();
                    }}
                  >
                    {hud.phase === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                )}
              </div>
            </div>
          )}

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
          <div className="panel">
            <h3 className="panel-heading">
              <span>Live Run</span>
              {hud.combo > 1 && <span style={{ color: '#fbbf24' }}>{hud.combo}x Combo</span>}
            </h3>

            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Depth</div>
                <div className="stat-value">{hud.depthMeters}m</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Score</div>
                <div className="stat-value">{hud.score.toLocaleString()}</div>
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: !hud.mobAlerted
                    ? hud.suspicion > 50
                      ? '#f87171'
                      : '#fbbf24'
                    : hud.suspicion > 60
                    ? '#f87171'
                    : '#cbd5e1',
                }}
              >
                <span>
                  {hud.mobAlerted
                    ? 'Gangster Spotlight Suspicion'
                    : hud.suspicion > 0
                    ? 'Mobsters Losing Patience'
                    : 'Mobsters Watching (Surface)'}
                </span>
                <strong>{hud.mobAlerted || hud.suspicion > 0 ? `${hud.suspicion}%` : 'Calm'}</strong>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${hud.mobAlerted || hud.suspicion > 0 ? hud.suspicion : 0}%`,
                    background:
                      hud.suspicion > 65
                        ? '#ef4444'
                        : hud.suspicion > 35
                        ? '#f59e0b'
                        : '#38bdf8',
                  }}
                />
              </div>
            </div>

            <div className="meter-wrap" style={{ marginTop: 10 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: hud.goldRushTimer > 0 ? '#fde047' : '#fcd34d',
                }}
              >
                <span>
                  {hud.goldRushTimer > 0 ? 'GOLD RUSH ACTIVE!' : 'Gold Rush Bar'}
                </span>
                <strong>
                  {hud.goldRushTimer > 0
                    ? `${hud.goldRushTimer.toFixed(1)}s`
                    : `${hud.goldRushCharge}%`}
                </strong>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${
                    hud.goldRushTimer > 0 && hud.goldRushTimer <= 3.5 ? 'gold-rush-ending' : ''
                  }`}
                  style={{
                    width: `${
                      hud.goldRushTimer > 0
                        ? Math.min(100, Math.round((hud.goldRushTimer / GOLD_RUSH_DURATION) * 100))
                        : hud.goldRushCharge
                    }%`,
                    background:
                      hud.goldRushTimer > 0
                        ? 'linear-gradient(90deg, #facc15, #f97316)'
                        : '#eab308',
                  }}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 10,
                fontSize: 12,
                color: '#94a3b8',
              }}
            >
              <span>
                {hud.mobAlerted
                  ? `Cave-In Lead: ${hud.heatDistanceMeters}m`
                  : `Chase starts at: ${hud.depthMeters + hud.heatDistanceMeters}m`}
              </span>
              <span>Checkpoints: {hud.checkpointsReached}</span>
            </div>

            {(hud.sharpEdgeTimer > 0 || hud.flareBlindTimer > 0 || hud.goldRushTimer > 0) && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {hud.goldRushTimer > 0 && (
                  <span
                    className={`title-badge ${
                      hud.goldRushTimer <= 3.5 ? 'gold-rush-ending' : ''
                    }`}
                    style={{ marginBottom: 0, color: '#fde047' }}
                  >
                    Gold Rush {hud.goldRushTimer.toFixed(1)}s
                  </span>
                )}
                {hud.sharpEdgeTimer > 0 && (
                  <span className="title-badge" style={{ marginBottom: 0, color: '#facc15' }}>
                    Jackhammer {hud.sharpEdgeTimer.toFixed(1)}s
                  </span>
                )}
                {hud.flareBlindTimer > 0 && (
                  <span className="title-badge" style={{ marginBottom: 0, color: '#fb923c' }}>
                    Mob Blinded {hud.flareBlindTimer.toFixed(1)}s
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="panel">
            <h3 className="panel-heading">Controls</h3>
            {renderControlModeToggle()}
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
                    <kbd>Right-Click</kbd> / <kbd>Space</kbd>
                  </span>
                  <span>Power shovel strike (2x dmg)</span>
                </>
              ) : (
                <>
                  <span>
                    <kbd>S</kbd> + <kbd>A</kbd>/<kbd>D</kbd>
                  </span>
                  <span>Dig diagonally down-left / down-right</span>

                  <span>
                    <kbd>Space</kbd>
                  </span>
                  <span>Power shovel strike (2x dmg)</span>
                </>
              )}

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
              <span>Take Escape Hatch (at 150m, 300m...)</span>

              <span>
                <kbd>P</kbd> / <kbd>M</kbd>
              </span>
              <span>Pause / Mute audio</span>
            </div>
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

      {/* Mobile Touch Controls */}
      <div className="touch-controls">
        <div className="touch-group">
          <button className="touch-btn" {...bindTouch('left')}>
            ◀
          </button>
          <button className="touch-btn" {...bindTouch('down')}>
            ▼
          </button>
          <button className="touch-btn" {...bindTouch('right')}>
            ▶
          </button>
        </div>
        <div className="touch-group">
          <button className="touch-btn" {...bindTouch('up')}>
            Hop
          </button>
          <button
            className="touch-btn"
            style={{ background: '#b45309', borderColor: '#f59e0b' }}
            {...bindTouch('powerDig')}
          >
            Dig!
          </button>
        </div>
      </div>
    </div>
  );
}
