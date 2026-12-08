import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountBar } from './components/AccountBar';
import { AudioControls } from './components/AudioControls';
import { DeathIllustration } from './components/DeathIllustration';
import { IntroSlideshow } from './components/IntroSlideshow';
import { FloatingHudBar, LiveRunPanel } from './components/LiveHud';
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
  getStratumForDepth,
} from './game/constants';
import { DiggerGameEngine } from './game/engine';
import {
  DEATH_CAUSE_META,
  ZONE_META,
  attachGuestRunToken,
  clearGuestProfile,
  cloudStatsToRecordProfile,
  createEmptyCauseMap,
  createEmptyZoneMap,
  formatPlaytestSummary,
  loadControlMode,
  loadGuestProfile,
  toLocalDateTag,
} from './game/storage';
import type {
  AudioSettings,
  CauseOfEnd,
  ControlMode,
  DeathLogEntry,
  GuestProfile,
  HudSnapshot,
  RunStats,
} from './game/types';

type RunBreakdownEntry = Omit<DeathLogEntry, 'cause'> & { cause: CauseOfEnd };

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
  const [belowTab, setBelowTab] = useState<'record' | 'ranks' | 'friends'>('record');
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => soundFx.getSettings());
  const [copiedStats, setCopiedStats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statsTab, setStatsTab] = useState<'cause' | 'zone'>('cause');
  const [statsDateFilter, setStatsDateFilter] = useState<string>('all');
  const [expandedStatKey, setExpandedStatKey] = useState<string | null>(null);
  const [selectedDeath, setSelectedDeath] = useState<{
    rowKey: string;
    entry: RunBreakdownEntry;
    chipId: string;
  } | null>(null);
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

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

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

  const handleCopyStats = async () => {
    const summary = formatPlaytestSummary(activeRecord, statsDateFilter);
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedStats(true);
      window.setTimeout(() => setCopiedStats(false), 1800);
    } catch {
      window.prompt('Copy your playtest stats:', summary);
    }
  };

  const handleResetStats = () => {
    if (isCloudRecord) return;
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setGuest(clearGuestProfile());
    setStatsDateFilter('all');
    setSelectedDeath(null);
    setConfirmReset(false);
  };

  const shortCauseTag = (cause: CauseOfEnd): { label: string; color: string } => {
    if (cause === 'escaped') return { label: 'Escaped', color: '#34d399' };
    const found = DEATH_CAUSE_META.find((m) => m.cause === cause);
    return found
      ? { label: found.shortLabel, color: found.color }
      : { label: cause, color: '#94a3b8' };
  };

  const zoneLabelFor = (stratum: DeathLogEntry['stratum']): string =>
    ZONE_META.find((z) => z.zone === stratum)?.label ?? stratum;

  const formatTimeTag = (iso: string): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatSecsCompact = (secs?: number): string => {
    if (typeof secs !== 'number' || !Number.isFinite(secs)) return '—';
    if (secs >= 60) {
      const m = Math.floor(secs / 60);
      const rem = (secs - m * 60).toFixed(1).padStart(4, '0');
      return `${m}m ${rem}s`;
    }
    return `${secs.toFixed(1)}s`;
  };

  const availableDeathDates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of activeRecord.deathLog) {
      const tag = entry.dateTag || toLocalDateTag(entry.playedAt);
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateTag, count]) => ({ dateTag, count }));
  }, [activeRecord.deathLog]);

  const activeDateFilter =
    statsDateFilter !== 'all' &&
    availableDeathDates.some((d) => d.dateTag === statsDateFilter)
      ? statsDateFilter
      : 'all';

  const scopedStats = useMemo(() => {
    const isFiltered = activeDateFilter !== 'all';
    const filteredLog = isFiltered
      ? activeRecord.deathLog.filter(
          (e) => (e.dateTag || toLocalDateTag(e.playedAt)) === activeDateFilter
        )
      : activeRecord.deathLog;

    const causeCounts = isFiltered ? createEmptyCauseMap() : activeRecord.causeCounts;
    const depthByCause = isFiltered ? createEmptyCauseMap() : activeRecord.depthByCause;
    const deathsByZone = isFiltered ? createEmptyZoneMap() : activeRecord.deathsByZone;

    if (isFiltered) {
      for (const e of filteredLog) {
        causeCounts[e.cause] += 1;
        depthByCause[e.cause] += e.depthMeters;
        deathsByZone[e.stratum] += 1;
      }
    }

    const total = DEATH_CAUSE_META.reduce(
      (sum, item) => sum + (causeCounts[item.cause] ?? 0),
      0
    );
    const sortedCauses = [...DEATH_CAUSE_META].sort(
      (a, b) => (causeCounts[b.cause] ?? 0) - (causeCounts[a.cause] ?? 0)
    );

    return {
      deathLog: filteredLog,
      causeCounts,
      depthByCause,
      deathsByZone,
      totalDeaths: total,
      sortedCauses,
    };
  }, [activeRecord, activeDateFilter]);

  const toggleDeathSelection = (rowKey: string, entry: RunBreakdownEntry, chipId: string) => {
    setSelectedDeath((prev) =>
      prev && prev.rowKey === rowKey && prev.chipId === chipId
        ? null
        : { rowKey, entry, chipId }
    );
  };

  const runStatsToDetailEntry = (run: RunStats): RunBreakdownEntry => ({
    depthMeters: run.depthMeters,
    cause: run.causeOfEnd,
    stratum: run.endStratum ?? getStratumForDepth(run.depthMeters),
    playedAt: run.playedAt,
    dateTag: run.dateTag || toLocalDateTag(run.playedAt),
    durationSeconds: run.durationSeconds,
    longestGoldRushSeconds: run.longestGoldRushSeconds,
    longestEnlightenedSeconds: run.longestEnlightenedSeconds,
    soberSeconds: run.soberSeconds,
    score: run.score,
  });

  const renderDeathDetail = (rowKey: string) => {
    if (!selectedDeath || selectedDeath.rowKey !== rowKey) return null;
    const { entry } = selectedDeath;
    const tag = shortCauseTag(entry.cause);
    const dateTag = entry.dateTag || toLocalDateTag(entry.playedAt) || '—';
    const timeTag = formatTimeTag(entry.playedAt);

    return (
      <div className="death-detail-card">
        <div className="death-detail-head">
          <span>
            {entry.depthMeters}m{' '}
            <span style={{ color: tag.color }}>• {tag.label}</span>
            <span className="death-detail-sub"> • {zoneLabelFor(entry.stratum)}</span>
          </span>
          <button
            type="button"
            className="death-detail-close"
            aria-label="Close breakdown details"
            onClick={() => setSelectedDeath(null)}
          >
            ×
          </button>
        </div>
        <div className="death-detail-grid">
          <div className="death-detail-item">
            <span className="death-detail-label">Date</span>
            <span className="death-detail-val">
              <span>{dateTag}</span>
              {dateTag !== '—' && activeDateFilter !== dateTag && (
                <button
                  type="button"
                  className="death-date-filter-pill"
                  onClick={() => {
                    setStatsDateFilter(dateTag);
                    setSelectedDeath(null);
                  }}
                >
                  Filter
                </button>
              )}
            </span>
          </div>
          <div className="death-detail-item">
            <span className="death-detail-label">Time</span>
            <span className="death-detail-val">
              <span>{timeTag}</span>
              {entry.durationSeconds !== undefined && (
                <span className="death-detail-sub">
                  {formatSecsCompact(entry.durationSeconds)}
                </span>
              )}
            </span>
          </div>
          <div className="death-detail-item">
            <span className="death-detail-label">Longest Gold Rush</span>
            <span className="death-detail-val" style={{ color: '#facc15' }}>
              {formatSecsCompact(entry.longestGoldRushSeconds)}
            </span>
          </div>
          <div className="death-detail-item">
            <span className="death-detail-label">Longest Enlightened</span>
            <span className="death-detail-val" style={{ color: '#f472b6' }}>
              {formatSecsCompact(entry.longestEnlightenedSeconds)}
            </span>
          </div>
          <div
            className="death-detail-item"
            style={entry.score === undefined ? { gridColumn: '1 / -1' } : undefined}
          >
            <span className="death-detail-label">Time Sober</span>
            <span className="death-detail-val" style={{ color: '#94a3b8' }}>
              <span>{formatSecsCompact(entry.soberSeconds)}</span>
              {entry.durationSeconds !== undefined && (
                <span className="death-detail-sub">
                  of {formatSecsCompact(entry.durationSeconds)} run
                </span>
              )}
            </span>
          </div>
          {entry.score !== undefined && (
            <div className="death-detail-item">
              <span className="death-detail-label">Score</span>
              <span className="death-detail-val" style={{ color: '#e2e8f0' }}>
                {entry.score.toLocaleString()} pts
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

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
  }, [hud.phase]);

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

        {/* Right Sidebar: Live Run (with Account Sign In/Up) & Always-Visible Controls */}
        <aside className="sidebar">
          {(!isMobileTouch || hud.phase === 'paused') && (
            <LiveRunPanel
              subscribe={subscribeHud}
              getSnapshot={getLiveHud}
              isMobile={isMobileTouch}
              accountSlot={accountBarNode}
            />
          )}

          <div className="panel controls-panel">
            <div className="panel-heading controls-heading">
              <h3 className="panel-heading-title">Controls</h3>
              <AudioControls settings={audioSettings} onChange={handleAudioChange} mode="bar" />
            </div>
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
        </aside>
      </div>

      {/* Underneath Gameplay Box: Record, Ranks & Friends */}
      <section className="panel below-stage-deck" aria-label="Record, Ranks, and Friends">
        {isMobileTouch && hud.phase !== 'paused' && (
          <div style={{ marginBottom: 10 }}>{accountBarNode}</div>
        )}

        <div className="deck-tabs deck-tabs--3" role="tablist" aria-label="Player records and online tabs">
          <button
            type="button"
            role="tab"
            aria-selected={belowTab === 'record'}
            className={`deck-tab-btn ${belowTab === 'record' ? 'active' : ''}`}
            onClick={() => setBelowTab('record')}
          >
            Record
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={belowTab === 'ranks'}
            className={`deck-tab-btn ${belowTab === 'ranks' ? 'active' : ''}`}
            onClick={() => setBelowTab('ranks')}
          >
            Ranks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={belowTab === 'friends'}
            className={`deck-tab-btn ${belowTab === 'friends' ? 'active' : ''}`}
            onClick={() => setBelowTab('friends')}
          >
            Friends{social.incomingFriendCount > 0 ? ` (${social.incomingFriendCount})` : ''}
          </button>
        </div>

        {belowTab === 'record' && (
          <div>
            <div className="record-summary-row">
              <span>
                {isCloudRecord && social.myStats
                  ? `@${social.myStats.handle} Cloud Record`
                  : 'Local Guest Record'}
              </span>
              <span style={{ color: '#64748b', fontSize: 11 }}>
                {activeRecord.totalRuns} runs • {activeRecord.totalEscapes} escapes
              </span>
            </div>

            <div className="stat-grid below-stat-grid">
              <div className="stat-box">
                <div className="stat-label">Best Depth</div>
                <div className="stat-value" style={{ color: '#fbbf24' }}>
                  {activeRecord.bestDepth}m
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Best Score</div>
                <div className="stat-value" style={{ color: '#34d399' }}>
                  {activeRecord.bestScore.toLocaleString()}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Best Enlightened Streak</div>
                <div className="stat-value" style={{ color: '#f472b6' }}>
                  {activeRecord.bestEnlightenedSeconds.toFixed(1)}s
                </div>
              </div>
            </div>

            {activeRecord.totalRuns > 0 && (
              <div className="death-breakdown">
                <div className="death-breakdown-header">
                  <span>Deaths ({scopedStats.totalDeaths})</span>
                  <div className="stats-action-row">
                    {availableDeathDates.length > 0 && (
                      <select
                        className="stats-date-select"
                        aria-label="Filter deaths by date"
                        value={activeDateFilter}
                        onChange={(e) => {
                          setStatsDateFilter(e.target.value);
                          setSelectedDeath(null);
                        }}
                      >
                        <option value="all">All Dates</option>
                        {availableDeathDates.map((d) => (
                          <option key={d.dateTag} value={d.dateTag}>
                            {d.dateTag} ({d.count})
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      className="stats-mini-btn"
                      onClick={handleCopyStats}
                    >
                      {copiedStats ? 'Copied!' : 'Copy Stats'}
                    </button>
                    {!isCloudRecord && (
                      <button
                        type="button"
                        className={`stats-mini-btn ${confirmReset ? 'danger' : ''}`}
                        onClick={handleResetStats}
                      >
                        {confirmReset ? 'Confirm?' : 'Reset'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="stats-tab-row" role="tablist" aria-label="Death breakdown view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={statsTab === 'cause'}
                    className={`stats-tab-btn ${statsTab === 'cause' ? 'active' : ''}`}
                    onClick={() => {
                      setStatsTab('cause');
                      setSelectedDeath(null);
                    }}
                  >
                    By Cause
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={statsTab === 'zone'}
                    className={`stats-tab-btn ${statsTab === 'zone' ? 'active' : ''}`}
                    onClick={() => {
                      setStatsTab('zone');
                      setSelectedDeath(null);
                    }}
                  >
                    By Zone
                  </button>
                </div>

                {statsTab === 'cause'
                  ? scopedStats.sortedCauses.map((item) => {
                      const rowKey = `cause:${item.cause}`;
                      const count = scopedStats.causeCounts[item.cause] ?? 0;
                      const pct =
                        scopedStats.totalDeaths > 0
                          ? Math.round((count / scopedStats.totalDeaths) * 100)
                          : 0;
                      const avgDepth =
                        count > 0
                          ? Math.round((scopedStats.depthByCause[item.cause] ?? 0) / count)
                          : null;
                      const entries = scopedStats.deathLog.filter((e) => e.cause === item.cause);
                      const isExpanded = expandedStatKey === rowKey;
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
                              {visibleEntries.map((entry, idx) => {
                                const chipId = `${entry.playedAt}-${idx}`;
                                const isSelected =
                                  selectedDeath?.rowKey === rowKey &&
                                  selectedDeath.chipId === chipId;
                                return (
                                  <button
                                    key={chipId}
                                    type="button"
                                    className={`death-height-chip ${isSelected ? 'is-selected' : ''}`}
                                    style={{ borderColor: `${item.color}55`, color: '#cbd5e1' }}
                                    title="Click for death breakdown"
                                    onClick={() => toggleDeathSelection(rowKey, entry, chipId)}
                                  >
                                    {entry.depthMeters}m
                                  </button>
                                );
                              })}
                              {entries.length > 6 && (
                                <button
                                  type="button"
                                  className="death-height-more"
                                  onClick={() => setExpandedStatKey(isExpanded ? null : rowKey)}
                                >
                                  {isExpanded ? 'Less' : `+${entries.length - 6} more`}
                                </button>
                              )}
                            </div>
                          )}
                          {renderDeathDetail(rowKey)}
                        </div>
                      );
                    })
                  : ZONE_META.map((z) => {
                      const rowKey = `zone:${z.zone}`;
                      const count = scopedStats.deathsByZone[z.zone] ?? 0;
                      const pct =
                        scopedStats.totalDeaths > 0
                          ? Math.round((count / scopedStats.totalDeaths) * 100)
                          : 0;
                      const entries = scopedStats.deathLog.filter((e) => e.stratum === z.zone);
                      const isExpanded = expandedStatKey === rowKey;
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
                                const chipId = `${entry.playedAt}-${idx}`;
                                const isSelected =
                                  selectedDeath?.rowKey === rowKey &&
                                  selectedDeath.chipId === chipId;
                                return (
                                  <button
                                    key={chipId}
                                    type="button"
                                    className={`death-height-chip ${isSelected ? 'is-selected' : ''}`}
                                    style={{ borderColor: `${tag.color}66` }}
                                    title={`${entry.depthMeters}m — ${tag.label} (click for breakdown)`}
                                    onClick={() => toggleDeathSelection(rowKey, entry, chipId)}
                                  >
                                    <strong>{entry.depthMeters}m</strong>{' '}
                                    <span style={{ color: tag.color }}>{tag.label}</span>
                                  </button>
                                );
                              })}
                              {entries.length > 8 && (
                                <button
                                  type="button"
                                  className="death-height-more"
                                  onClick={() => setExpandedStatKey(isExpanded ? null : rowKey)}
                                >
                                  {isExpanded ? 'Less' : `+${entries.length - 8} more`}
                                </button>
                              )}
                            </div>
                          )}
                          {renderDeathDetail(rowKey)}
                        </div>
                      );
                    })}
              </div>
            )}

            {activeRecord.recentRuns.length > 0 ? (
              <>
                <div className="below-grid-list">
                  {activeRecord.recentRuns.slice(0, 6).map((run) => {
                    const tag = shortCauseTag(run.causeOfEnd);
                    const isSelected =
                      selectedDeath?.rowKey === 'recent_runs' && selectedDeath.chipId === run.id;
                    return (
                      <button
                        key={run.id}
                        type="button"
                        className={`run-row is-clickable ${isSelected ? 'is-selected' : ''}`}
                        title="Click for run breakdown"
                        aria-pressed={isSelected}
                        onClick={() =>
                          toggleDeathSelection(
                            'recent_runs',
                            runStatsToDetailEntry(run),
                            run.id
                          )
                        }
                      >
                        <span>
                          <strong>{run.depthMeters}m</strong>{' '}
                          <span style={{ color: tag.color, fontSize: 11 }}>• {tag.label}</span>
                        </span>
                        <span style={{ color: '#cbd5e1' }}>{run.score.toLocaleString()} pts</span>
                      </button>
                    );
                  })}
                </div>
                {renderDeathDetail('recent_runs')}
              </>
            ) : (
              <p className="guest-note" style={{ marginTop: 0 }}>
                No runs recorded yet. Grab your shovel and dive in!
              </p>
            )}
          </div>
        )}

        {(belowTab === 'ranks' || belowTab === 'friends') && (
          <SocialPanel
            section={belowTab === 'friends' ? 'friends' : 'ranks'}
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
            onScopeChange={social.setScope}
            onInviteFriend={social.inviteFriend}
            onAcceptInvite={social.acceptInvite}
            onDeclineInvite={social.declineInvite}
            onRemoveFriend={social.unfriend}
            onToggleFriendStats={social.toggleFriendStats}
          />
        )}
      </section>
    </div>
  );
}
