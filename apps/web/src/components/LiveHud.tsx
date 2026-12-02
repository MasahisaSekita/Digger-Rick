import { useSyncExternalStore } from 'react';
import {
  ENLIGHTENED_DURATION,
  GOLD_RUSH_DURATION,
  HANGOVER_DURATION,
  MAX_STORED_FLARES,
  getEnlightenedChainTier,
} from '../game/constants';
import type { HudSnapshot } from '../game/types';

export type HudSubscribe = (listener: () => void) => () => void;
export type HudGetter = () => HudSnapshot;

function FlareItemIcon({
  active,
  compact = false,
}: {
  active: boolean;
  compact?: boolean;
}) {
  const width = compact ? 10 : 13;
  const height = compact ? 16 : 20;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 14 22"
      aria-hidden="true"
      style={{
        display: 'block',
        flexShrink: 0,
        filter: active ? 'drop-shadow(0 0 4px rgba(251, 146, 60, 0.75))' : 'none',
      }}
    >
      {/* Brass ignition cap (solid gold when filled, hollow outline when empty) */}
      <rect
        x="3"
        y="1"
        width="8"
        height="3"
        rx="1"
        fill={active ? '#fbbf24' : 'transparent'}
        stroke={active ? 'none' : '#64748b'}
        strokeWidth="1"
      />
      {/* Flare canister cylinder (lit orange when filled, empty dashed slot when empty) */}
      <rect
        x="2"
        y="3.5"
        width="10"
        height="16.5"
        rx="3"
        fill={active ? '#ea580c' : 'rgba(15, 23, 42, 0.65)'}
        stroke={active ? '#7c2d12' : '#64748b'}
        strokeWidth="1.4"
        strokeDasharray={active ? undefined : '2.2 1.6'}
      />
      {/* Lit yellow core spark */}
      {active && <circle cx="7" cy="11.5" r="3" fill="#fef08a" />}
    </svg>
  );
}

interface FloatingHudBarProps {
  subscribe: HudSubscribe;
  getSnapshot: HudGetter;
  isMobile?: boolean;
  onEscape: () => void;
  onThrowFlare: () => void;
  onToggleControlMode: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function FloatingHudBar({
  subscribe,
  getSnapshot,
  isMobile = false,
  onEscape,
  onThrowFlare,
  onToggleControlMode,
  onToggleMute,
  onTogglePause,
}: FloatingHudBarProps) {
  const hud = useSyncExternalStore(subscribe, getSnapshot);
  if (hud.phase === 'title') return null;

  const flaresReady = hud.storedFlares > 0;
  const enlightenedTimer = Math.max(hud.moonshineTimer, hud.nauseaTimer);
  const hudActivePhase = hud.phase === 'playing' || hud.phase === 'paused' || hud.phase === 'dying';
  const showEnlightenedStreak =
    hudActivePhase &&
    ((hud.moonshineTimer > 0 && hud.nauseaTimer > 0) || hud.enlightenedActive);
  const showHangoverCard = !showEnlightenedStreak && hudActivePhase && hud.hangoverTimer > 0;
  const hangoverPct = Math.max(
    0,
    Math.min(100, Math.round((hud.hangoverTimer / HANGOVER_DURATION) * 100))
  );
  const styleTier = getEnlightenedChainTier(hud.enlightenedChain);
  const heldByGoldRush = showEnlightenedStreak && enlightenedTimer <= 0 && hud.goldRushTimer > 0;
  const styleMeterPct = heldByGoldRush
    ? Math.max(0, Math.min(100, Math.round((hud.goldRushTimer / GOLD_RUSH_DURATION) * 100)))
    : Math.max(0, Math.min(100, Math.round((enlightenedTimer / ENLIGHTENED_DURATION) * 100)));

  return (
    <>
      <div className="hud-bar">
        <div className="hud-pill">
          <strong style={{ color: '#fbbf24' }}>{hud.depthMeters}m</strong>
          <span style={{ color: '#94a3b8', marginLeft: 6 }}>{hud.stratumLabel}</span>
        </div>

        <div className="hud-actions">
          {(hud.phase === 'playing' || hud.phase === 'paused' || hud.phase === 'dying') && (
            <button
              type="button"
              className={`icon-btn hud-flare-chip ${flaresReady ? 'ready' : ''}`}
              title="Flares — press Space to throw (stores up to 2; 3rd auto-throws)"
              onClick={(e) => {
                e.currentTarget.blur();
                onThrowFlare();
              }}
            >
              <span>Flares</span>
              <span className="hud-flare-icons">
                {Array.from({ length: MAX_STORED_FLARES }, (_, idx) => (
                  <FlareItemIcon key={idx} active={idx < hud.storedFlares} compact />
                ))}
              </span>
              <span className="hud-flare-count">
                {hud.storedFlares}/{MAX_STORED_FLARES}
              </span>
            </button>
          )}
          {hud.nearEscapeHatch && hud.phase === 'playing' && (
            <button
              className="icon-btn"
              style={{ background: '#059669', color: '#ecfdf5', borderColor: '#34d399' }}
              onClick={onEscape}
            >
              Escape [E]
            </button>
          )}
          {!isMobile && (
            <button
              className="icon-btn"
              title="Switch between Mouse + Keyboard and Keyboard Only controls"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleControlMode();
              }}
            >
              {hud.controlMode === 'keyboard' ? 'Keys Only' : 'Mouse+Keys'}
            </button>
          )}
          <button
            className="icon-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
          >
            {hud.muted ? 'Unmute' : 'Sound'}
          </button>
          {(hud.phase === 'playing' || hud.phase === 'paused') && (
            <button
              className="icon-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
            >
              {hud.phase === 'paused' ? 'Resume' : 'Pause'}
            </button>
          )}
        </div>
      </div>

      {(showEnlightenedStreak || showHangoverCard) && (
        <div className="style-rank-anchor" aria-live="polite">
          {showEnlightenedStreak ? (
            <div
              key={styleTier.level}
              className={`style-rank-card ${styleTier.level >= 5 ? 'is-max' : ''}`}
              style={{
                background: styleTier.bg,
                borderColor: styleTier.border,
                boxShadow: styleTier.glow,
              }}
            >
              <div className="style-rank-row">
                <span
                  className="style-rank-grade"
                  style={{
                    color: styleTier.color,
                    textShadow: `0 2px 0 rgba(0, 0, 0, 0.85), 0 0 14px ${styleTier.accent}`,
                  }}
                >
                  {styleTier.grade}
                </span>
                <div className="style-rank-meta">
                  <span className="style-rank-kicker" style={{ color: styleTier.accent }}>
                    {styleTier.level >= 5
                      ? 'MAX CHAIN'
                      : heldByGoldRush
                      ? 'GOLD RUSH HOLD'
                      : 'SHROOM + SHINE'}
                  </span>
                  <span className="style-rank-title" style={{ color: styleTier.color }}>
                    {styleTier.title}
                  </span>
                </div>
              </div>
              <div className="style-rank-meter-track">
                <div
                  className="style-rank-meter-fill"
                  style={{
                    width: `${styleMeterPct}%`,
                    background: heldByGoldRush ? '#facc15' : styleTier.accent,
                  }}
                />
              </div>
            </div>
          ) : (
            <div
              key="hangover"
              className="style-rank-card"
              style={{
                background: 'rgba(11, 15, 24, 0.92)',
                borderColor: 'rgba(148, 163, 184, 0.72)',
                boxShadow: '0 8px 24px rgba(2, 6, 23, 0.75)',
              }}
            >
              <div className="style-rank-row">
                <span
                  className="style-rank-grade"
                  style={{
                    color: hangoverPct < 25 ? '#fbbf24' : '#cbd5e1',
                    fontSize: '15px',
                    minWidth: '46px',
                    textShadow: '0 2px 0 rgba(0, 0, 0, 0.85)',
                  }}
                >
                  {hud.hangoverTimer.toFixed(1)}s
                </span>
                <div className="style-rank-meta">
                  <span className="style-rank-kicker" style={{ color: '#94a3b8' }}>
                    {hud.goldRushCharge >= 100
                      ? 'GOLD RUSH QUEUED • NO BUFFS'
                      : 'SOBER COOLDOWN • NO BUFFS'}
                  </span>
                  <span className="style-rank-title" style={{ color: '#e2e8f0' }}>
                    HANGOVER
                  </span>
                </div>
              </div>
              <div className="style-rank-meter-track">
                <div
                  className="style-rank-meter-fill"
                  style={{
                    width: `${hangoverPct}%`,
                    background: hangoverPct < 25 ? '#fbbf24' : '#94a3b8',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

interface LiveRunPanelProps {
  subscribe: HudSubscribe;
  getSnapshot: HudGetter;
}

export function LiveRunPanel({ subscribe, getSnapshot }: LiveRunPanelProps) {
  const hud = useSyncExternalStore(subscribe, getSnapshot);

  return (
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
            color:
              hud.goldRushTimer > 0
                ? '#fde047'
                : hud.goldRushCharge >= 100 && hud.hangoverTimer > 0
                ? '#cbd5e1'
                : '#fcd34d',
          }}
        >
          <span>
            {hud.goldRushTimer > 0
              ? 'GOLD RUSH ACTIVE!'
              : hud.goldRushCharge >= 100 && hud.hangoverTimer > 0
              ? 'GOLD RUSH QUEUED (HANGOVER)'
              : 'Gold Rush Bar'}
          </span>
          <strong>
            {hud.goldRushTimer > 0 ? `${hud.goldRushTimer.toFixed(1)}s` : `${hud.goldRushCharge}%`}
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
                  : hud.goldRushCharge >= 100 && hud.hangoverTimer > 0
                  ? 'linear-gradient(90deg, #94a3b8, #eab308)'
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
            ? `Mob Squad Lead: ${hud.heatDistanceMeters}m`
            : `Chase starts at: ${hud.depthMeters + hud.heatDistanceMeters}m`}
        </span>
        <span>Checkpoints: {hud.checkpointsReached}</span>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 8,
          fontSize: 12,
          color: hud.storedFlares > 0 ? '#fdba74' : '#94a3b8',
        }}
      >
        <span>Stored Flares [Space]</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {Array.from({ length: MAX_STORED_FLARES }, (_, idx) => (
            <FlareItemIcon key={idx} active={idx < hud.storedFlares} />
          ))}
          <strong>
            {hud.storedFlares}/{MAX_STORED_FLARES}
            {hud.storedFlares >= MAX_STORED_FLARES ? ' (MAX)' : ''}
          </strong>
        </span>
      </div>

      {hud.longestEnlightenedSeconds > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 6,
            fontSize: 12,
            color: '#f0abfc',
          }}
        >
          <span>Longest Enlightened (Run)</span>
          <strong>{hud.longestEnlightenedSeconds.toFixed(1)}s</strong>
        </div>
      )}

      {(hud.sharpEdgeTimer > 0 ||
        hud.flareBlindTimer > 0 ||
        hud.moonshineTimer > 0 ||
        hud.nauseaTimer > 0 ||
        hud.enlightenedActive ||
        hud.hangoverTimer > 0 ||
        hud.goldRushTimer > 0) && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {hud.goldRushTimer > 0 && (
            <span
              className={`title-badge ${hud.goldRushTimer <= 3.5 ? 'gold-rush-ending' : ''}`}
              style={{ marginBottom: 0, color: '#fde047' }}
            >
              Gold Rush {hud.goldRushTimer.toFixed(1)}s
            </span>
          )}
          {(hud.moonshineTimer > 0 && hud.nauseaTimer > 0) || hud.enlightenedActive ? (
            (() => {
              const chainTier = getEnlightenedChainTier(hud.enlightenedChain);
              const timerLabel =
                hud.moonshineTimer > 0
                  ? `${hud.moonshineTimer.toFixed(1)}s`
                  : '0.0s (Gold Rush)';
              return (
                <>
                  <span className="title-badge" style={{ marginBottom: 0, color: '#34d399' }}>
                    Invincible {timerLabel}
                  </span>
                  <span
                    className="title-badge"
                    style={{
                      marginBottom: 0,
                      color: chainTier.color,
                      borderColor: chainTier.border,
                      background: chainTier.bg,
                    }}
                  >
                    Enlightened{hud.enlightenedChain >= 2 ? ` x${hud.enlightenedChain}` : ''}{' '}
                    {hud.enlightenedStreakSeconds.toFixed(1)}s • Fast Dig
                  </span>
                </>
              );
            })()
          ) : (
            <>
              {hud.moonshineTimer > 0 && (
                <span className="title-badge" style={{ marginBottom: 0, color: '#34d399' }}>
                  Moonshine {hud.moonshineTimer.toFixed(1)}s • Fast Dig
                  {hud.moonshineGrace ? ' + 1-Hit' : ''}
                </span>
              )}
              {hud.nauseaTimer > 0 && (
                <span className="title-badge" style={{ marginBottom: 0, color: '#a3e635' }}>
                  Nausea II {hud.nauseaTimer.toFixed(1)}s
                </span>
              )}
            </>
          )}
          {hud.sharpEdgeTimer > 0 && (
            <span className="title-badge" style={{ marginBottom: 0, color: '#fb923c' }}>
              Jackhammer {hud.sharpEdgeTimer.toFixed(1)}s
            </span>
          )}
          {hud.flareBlindTimer > 0 && (
            <span className="title-badge" style={{ marginBottom: 0, color: '#fb923c' }}>
              Mob Blinded {hud.flareBlindTimer.toFixed(1)}s
            </span>
          )}
          {hud.hangoverTimer > 0 && (
            <span
              className="title-badge"
              style={{
                marginBottom: 0,
                color: '#cbd5e1',
                borderColor: 'rgba(148, 163, 184, 0.45)',
                background: 'rgba(30, 41, 59, 0.72)',
              }}
            >
              Hangover {hud.hangoverTimer.toFixed(1)}s
            </span>
          )}
        </div>
      )}
    </div>
  );
}
