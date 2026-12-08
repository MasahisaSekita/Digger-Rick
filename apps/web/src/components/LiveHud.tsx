import { useSyncExternalStore, type ReactNode } from 'react';
import {
  ENLIGHTENED_DURATION,
  FLARE_BLIND_DURATION,
  GOLD_RUSH_DURATION,
  HANGOVER_DURATION,
  LOOT_ROOM_TURBO_DURATION,
  MAX_EXTRA_LIVES,
  MAX_STORED_FLARES,
  MOONSHINE_DURATION,
  NAUSEA_DURATION,
  SHARP_EDGE_DURATION,
  SHOCK_STUN_DURATION,
  TAR_BLIND_DURATION,
  getEnlightenedChainTier,
} from '../game/constants';
import type { HudSnapshot } from '../game/types';
import { RickStatusPortrait } from './RickStatusPortrait';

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

function HeartLifeIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`hud-heart-icon ${filled ? 'is-filled' : 'is-empty'}`}
      viewBox="0 0 20 18"
      aria-hidden="true"
    >
      <path
        d="M10 16.4S2.2 11.4 2.2 6.1C2.2 3.5 4.2 1.6 6.7 1.6c1.5 0 2.7.7 3.3 1.8.6-1.1 1.8-1.8 3.3-1.8 2.5 0 4.5 1.9 4.5 4.5 0 5.3-7.8 10.3-7.8 10.3z"
        fill={filled ? '#ef4444' : 'rgba(15, 23, 42, 0.58)'}
        stroke={filled ? '#991b1b' : 'rgba(248, 113, 113, 0.45)'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {filled && (
        <path
          d="M5.4 4.6c.5-.8 1.4-1.1 2.2-.8"
          fill="none"
          stroke="#fecdd3"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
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

interface ActiveEffectBar {
  id: string;
  label: string;
  timeText: string;
  pct: number;
  color: string;
  fill: string;
  ending?: boolean;
  mini?: boolean;
}

function clampPct(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

function buildActiveEffectBars(
  hud: HudSnapshot,
  showEnlightenedStreak: boolean,
  enlightenedTimer: number,
  styleTier: ReturnType<typeof getEnlightenedChainTier>
): ActiveEffectBar[] {
  const bars: ActiveEffectBar[] = [];

  if (hud.goldRushTimer > 0) {
    bars.push({
      id: 'gold_rush',
      label: 'GOLD RUSH',
      timeText: `${hud.goldRushTimer.toFixed(1)}s`,
      pct: clampPct(hud.goldRushTimer, GOLD_RUSH_DURATION),
      color: '#fef08a',
      fill: 'linear-gradient(90deg, #ca8a04, #facc15)',
      ending: hud.goldRushTimer <= 3.5,
    });
  } else {
    const rushReady = hud.goldRushCharge >= 100;
    const rushBlocked = rushReady && hud.hangoverTimer > 0;
    bars.push({
      id: 'gold_rush_charge',
      label: rushReady ? (rushBlocked ? 'RUSH LOCKED' : 'RUSH READY!') : 'RUSH',
      timeText: `${hud.goldRushCharge}%`,
      pct: Math.max(0, Math.min(100, hud.goldRushCharge)),
      color: rushReady ? (rushBlocked ? '#cbd5e1' : '#fde047') : '#fcd34d',
      fill: rushReady
        ? rushBlocked
          ? '#94a3b8'
          : 'linear-gradient(90deg, #eab308, #f59e0b)'
        : '#eab308',
      mini: true,
    });
  }

  if (showEnlightenedStreak) {
    const heldByGoldRush = enlightenedTimer <= 0 && hud.goldRushTimer > 0;
    bars.push({
      id: 'enlightened',
      label: hud.enlightenedChain >= 2 ? `ENLIGHTENED ${hud.enlightenedChain}x` : 'ENLIGHTENED',
      timeText: heldByGoldRush ? 'HOLD' : `${enlightenedTimer.toFixed(1)}s`,
      pct: heldByGoldRush
        ? clampPct(hud.goldRushTimer, GOLD_RUSH_DURATION)
        : clampPct(enlightenedTimer, ENLIGHTENED_DURATION),
      color: styleTier.color,
      fill: styleTier.accent,
    });
  } else {
    if (hud.moonshineTimer > 0) {
      bars.push({
        id: 'moonshine',
        label: hud.moonshineGrace ? 'MOONSHINE +1' : 'MOONSHINE',
        timeText: `${hud.moonshineTimer.toFixed(1)}s`,
        pct: clampPct(hud.moonshineTimer, MOONSHINE_DURATION),
        color: '#6ee7b7',
        fill: '#10b981',
      });
    }
    if (hud.nauseaTimer > 0) {
      bars.push({
        id: 'nausea',
        label: 'NAUSEA II',
        timeText: `${hud.nauseaTimer.toFixed(1)}s`,
        pct: clampPct(hud.nauseaTimer, NAUSEA_DURATION),
        color: '#bef264',
        fill: '#84cc16',
      });
    }
  }

  if (hud.turboDigTimer > 0) {
    bars.push({
      id: 'turbo_drill',
      label: 'TURBO AUGER',
      timeText: `${hud.turboDigTimer.toFixed(1)}s`,
      pct: clampPct(hud.turboDigTimer, LOOT_ROOM_TURBO_DURATION),
      color: '#bae6fd',
      fill: '#0284c7',
    });
  } else if (hud.sharpEdgeTimer > 0) {
    const sharpMax = hud.goldRushTimer > 0 ? GOLD_RUSH_DURATION : SHARP_EDGE_DURATION;
    bars.push({
      id: 'sharp_edge',
      label: 'JACKHAMMER',
      timeText: `${hud.sharpEdgeTimer.toFixed(1)}s`,
      pct: clampPct(hud.sharpEdgeTimer, sharpMax),
      color: '#fdba74',
      fill: '#f97316',
    });
  }

  if (hud.flareBlindTimer > 0) {
    bars.push({
      id: 'flare_blind',
      label: 'MOB BLIND',
      timeText: `${hud.flareBlindTimer.toFixed(1)}s`,
      pct: clampPct(hud.flareBlindTimer, FLARE_BLIND_DURATION),
      color: '#fed7aa',
      fill: '#fb923c',
    });
  }

  if (hud.shockTimer > 0) {
    bars.push({
      id: 'shock_stun',
      label: 'SHOCKED!',
      timeText: `${hud.shockTimer.toFixed(1)}s`,
      pct: clampPct(hud.shockTimer, SHOCK_STUN_DURATION),
      color: '#67e8f9',
      fill: '#06b6d4',
    });
  }

  if (hud.tarBlindTimer > 0) {
    bars.push({
      id: 'tar_blind',
      label: 'TAR BLIND',
      timeText: `${hud.tarBlindTimer.toFixed(1)}s`,
      pct: clampPct(hud.tarBlindTimer, TAR_BLIND_DURATION),
      color: '#fdba74',
      fill: '#78350f',
    });
  }

  if (!showEnlightenedStreak && hud.hangoverTimer > 0) {
    bars.push({
      id: 'hangover',
      label: hud.goldRushCharge >= 100 ? 'HANGOVER (LOCKED)' : 'HANGOVER',
      timeText: `${hud.hangoverTimer.toFixed(1)}s`,
      pct: clampPct(hud.hangoverTimer, HANGOVER_DURATION),
      color: '#d6d3d1',
      fill: '#a17045',
    });
  }

  return bars;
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
  const styleTier = getEnlightenedChainTier(hud.enlightenedChain);
  const heldByGoldRush = showEnlightenedStreak && enlightenedTimer <= 0 && hud.goldRushTimer > 0;
  const styleMeterPct = heldByGoldRush
    ? Math.max(0, Math.min(100, Math.round((hud.goldRushTimer / GOLD_RUSH_DURATION) * 100)))
    : Math.max(0, Math.min(100, Math.round((enlightenedTimer / ENLIGHTENED_DURATION) * 100)));
  const effectBars = hudActivePhase
    ? buildActiveEffectBars(hud, showEnlightenedStreak, enlightenedTimer, styleTier)
    : [];

  return (
    <>
      {showEnlightenedStreak && (
        <div className="style-rank-anchor" aria-live="polite">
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
        </div>
      )}

      <div className="hud-bar">
        <div className="hud-left-cluster">
          <div className="rick-status-unit">
            {hudActivePhase && (
              <div
                className={`hud-hearts-pill ${hud.lifeLostFreezeTimer > 0 ? 'is-breaking' : ''}`}
                aria-label={`Extra Lives: ${hud.extraLives} of ${MAX_EXTRA_LIVES}`}
                title={`Extra Lives: ${hud.extraLives}/${MAX_EXTRA_LIVES} (survive fatal hits)`}
              >
                {Array.from({ length: MAX_EXTRA_LIVES }, (_, idx) => (
                  <HeartLifeIcon key={idx} filled={idx < hud.extraLives} />
                ))}
              </div>
            )}
            <RickStatusPortrait
              phase={hud.phase}
              extraLives={hud.extraLives}
              moonshineTimer={hud.moonshineTimer}
              moonshineGrace={hud.moonshineGrace}
              nauseaTimer={hud.nauseaTimer}
              enlightenedActive={hud.enlightenedActive}
              enlightenedChain={hud.enlightenedChain}
              goldRushTimer={hud.goldRushTimer}
              hangoverTimer={hud.hangoverTimer}
              pukeTimer={hud.pukeTimer}
              flinchTimer={hud.flinchTimer}
              tarBlindTimer={hud.tarBlindTimer}
              shockTimer={hud.shockTimer}
              sharpEdgeTimer={hud.sharpEdgeTimer}
              suspicion={hud.suspicion}
              mobAlerted={hud.mobAlerted}
            />
            {hudActivePhase && (
              <button
                type="button"
                className={`rick-flare-dock ${flaresReady ? 'ready' : ''}`}
                title="Stored Flares — press Space or click to throw (max 2; blinds mobsters)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onThrowFlare();
                }}
              >
                <span className="hud-flare-icons">
                  {Array.from({ length: MAX_STORED_FLARES }, (_, idx) => (
                    <FlareItemIcon key={idx} active={idx < hud.storedFlares} compact />
                  ))}
                </span>
                <span className="rick-flare-num">
                  {hud.storedFlares}/{MAX_STORED_FLARES}
                </span>
              </button>
            )}
          </div>

          <div className="hud-left-telemetry">
            {effectBars.length > 0 && (
              <div className="hud-effect-bars" aria-label="Active Status Effects">
                {effectBars.map((bar) => (
                  <div
                    key={bar.id}
                    className={`hud-effect-bar ${bar.mini ? 'is-mini' : ''} ${
                      bar.ending ? 'gold-rush-ending' : ''
                    }`}
                    style={{ borderColor: `${bar.color}55` }}
                  >
                    <div
                      className="hud-effect-bar-fill"
                      style={{
                        width: `${bar.pct}%`,
                        background: bar.fill,
                      }}
                    />
                    <span className="hud-effect-bar-label" style={{ color: bar.color }}>
                      {bar.label}
                    </span>
                    <span className="hud-effect-bar-time">{bar.timeText}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="hud-pill">
              <strong style={{ color: '#fbbf24' }}>{hud.depthMeters}m</strong>
              <span className="hud-pill-stratum">{hud.stratumLabel}</span>
            </div>
          </div>
        </div>

        <div className="hud-right-stack">
          <div className="hud-actions">
            {hud.nearEscapeHatch && hud.phase === 'playing' && (
              <button
                className="icon-btn"
                style={{ background: '#059669', color: '#ecfdf5', borderColor: '#34d399' }}
                onClick={onEscape}
              >
                {isMobile ? 'Escape (1.25x)' : 'Escape [E] (1.25x)'}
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
      </div>
    </>
  );
}

interface LiveRunPanelProps {
  subscribe: HudSubscribe;
  getSnapshot: HudGetter;
  isMobile?: boolean;
  accountSlot?: ReactNode;
}

export function LiveRunPanel({
  subscribe,
  getSnapshot,
  isMobile = false,
  accountSlot,
}: LiveRunPanelProps) {
  const hud = useSyncExternalStore(subscribe, getSnapshot);

  return (
    <div className="panel live-run-panel">
      <h3 className="panel-heading">
        <span>Live Run</span>
        {hud.combo > 1 && <span style={{ color: '#fbbf24' }}>{hud.combo}x Combo</span>}
      </h3>

      {accountSlot}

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
                : hud.goldRushCharge >= 100
                ? hud.hangoverTimer > 0
                  ? '#cbd5e1'
                  : '#f59e0b'
                : '#fcd34d',
          }}
        >
          <span>
            {hud.goldRushTimer > 0
              ? 'GOLD RUSH ACTIVE!'
              : hud.goldRushCharge >= 100
              ? 'GOLD RUSH READY (NEED ENLIGHTENED)'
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
                  : hud.goldRushCharge >= 100
                  ? hud.hangoverTimer > 0
                    ? 'linear-gradient(90deg, #94a3b8, #eab308)'
                    : 'linear-gradient(90deg, #eab308, #f59e0b)'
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
        <span>{isMobile ? 'Stored Flares' : 'Stored Flares [Space]'}</span>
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
    </div>
  );
}
