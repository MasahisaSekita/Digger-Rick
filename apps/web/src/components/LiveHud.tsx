import { useSyncExternalStore } from 'react';
import { GOLD_RUSH_DURATION } from '../game/constants';
import type { HudSnapshot } from '../game/types';

export type HudSubscribe = (listener: () => void) => () => void;
export type HudGetter = () => HudSnapshot;

interface FloatingHudBarProps {
  subscribe: HudSubscribe;
  getSnapshot: HudGetter;
  onEscape: () => void;
  onToggleControlMode: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function FloatingHudBar({
  subscribe,
  getSnapshot,
  onEscape,
  onToggleControlMode,
  onToggleMute,
  onTogglePause,
}: FloatingHudBarProps) {
  const hud = useSyncExternalStore(subscribe, getSnapshot);
  if (hud.phase === 'title') return null;

  return (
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
            onClick={onEscape}
          >
            Escape [E]
          </button>
        )}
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
            color: hud.goldRushTimer > 0 ? '#fde047' : '#fcd34d',
          }}
        >
          <span>{hud.goldRushTimer > 0 ? 'GOLD RUSH ACTIVE!' : 'Gold Rush Bar'}</span>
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
          {hud.moonshineTimer > 0 && hud.nauseaTimer > 0 ? (
            <>
              <span className="title-badge" style={{ marginBottom: 0, color: '#34d399' }}>
                Invincible {hud.moonshineTimer.toFixed(1)}s
              </span>
              <span className="title-badge" style={{ marginBottom: 0, color: '#f472b6' }}>
                Enlightened {hud.enlightenedStreakSeconds.toFixed(1)}s • Fast Dig
              </span>
            </>
          ) : (
            <>
              {hud.moonshineTimer > 0 && (
                <span className="title-badge" style={{ marginBottom: 0, color: '#34d399' }}>
                  Moonshine {hud.moonshineTimer.toFixed(1)}s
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
        </div>
      )}
    </div>
  );
}
