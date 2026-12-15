import { useMemo, useState } from 'react';
import { getStratumForDepth } from '../game/constants';
import {
  DEATH_CAUSE_META,
  ZONE_META,
  createEmptyCauseMap,
  createEmptyZoneMap,
  formatPlaytestSummary,
  toLocalDateTag,
} from '../game/storage';
import type { CauseOfEnd, DeathLogEntry, GuestProfile, RunStats } from '../game/types';

type RunBreakdownEntry = Omit<DeathLogEntry, 'cause'> & { cause: CauseOfEnd };
type RecordSubView = 'runs' | 'cause' | 'zone';

const INITIAL_RUNS_LIMIT = 12;
const RUNS_PAGE_STEP = 12;
const INITIAL_CHIPS_LIMIT = 12;

interface RecordPanelProps {
  record: GuestProfile;
  isCloudRecord: boolean;
  cloudHandle?: string | null;
  hasMoreRuns?: boolean;
  loadingMoreRuns?: boolean;
  onLoadMoreRuns?: () => Promise<void>;
  onResetGuest: () => void;
}

function shortCauseTag(cause: CauseOfEnd): { label: string; color: string } {
  if (cause === 'escaped') return { label: 'Escaped', color: '#34d399' };
  const found = DEATH_CAUSE_META.find((m) => m.cause === cause);
  return found
    ? { label: found.shortLabel, color: found.color }
    : { label: cause, color: '#94a3b8' };
}

function zoneLabelFor(stratum: DeathLogEntry['stratum']): string {
  return ZONE_META.find((z) => z.zone === stratum)?.label ?? stratum;
}

function formatTimeTag(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatSecsCompact(secs?: number): string {
  if (typeof secs !== 'number' || !Number.isFinite(secs)) return '—';
  if (secs >= 60) {
    const m = Math.floor(secs / 60);
    const rem = (secs - m * 60).toFixed(1).padStart(4, '0');
    return `${m}m ${rem}s`;
  }
  return `${secs.toFixed(1)}s`;
}

function runStatsToDetailEntry(run: RunStats): RunBreakdownEntry {
  return {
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
  };
}

export function RecordPanel({
  record,
  isCloudRecord,
  cloudHandle,
  hasMoreRuns = false,
  loadingMoreRuns = false,
  onLoadMoreRuns,
  onResetGuest,
}: RecordPanelProps) {
  const [subView, setSubView] = useState<RecordSubView>('runs');
  const [statsDateFilter, setStatsDateFilter] = useState<string>('all');
  const [showZeroRows, setShowZeroRows] = useState(false);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [runsDisplayLimit, setRunsDisplayLimit] = useState(INITIAL_RUNS_LIMIT);
  const [chipDisplayLimits, setChipDisplayLimits] = useState<Record<string, number>>({});
  const [selectedDetail, setSelectedDetail] = useState<{
    scopeKey: string;
    entry: RunBreakdownEntry;
    itemId: string;
  } | null>(null);
  const [copiedStats, setCopiedStats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const availableDeathDates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of record.deathLog) {
      const tag = entry.dateTag || toLocalDateTag(entry.playedAt);
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateTag, count]) => ({ dateTag, count }));
  }, [record.deathLog]);

  const activeDateFilter =
    statsDateFilter !== 'all' &&
    availableDeathDates.some((d) => d.dateTag === statsDateFilter)
      ? statsDateFilter
      : 'all';

  const scopedStats = useMemo(() => {
    const isFiltered = activeDateFilter !== 'all';
    const filteredLog = isFiltered
      ? record.deathLog.filter(
          (e) => (e.dateTag || toLocalDateTag(e.playedAt)) === activeDateFilter
        )
      : record.deathLog;

    const causeCounts = isFiltered ? createEmptyCauseMap() : record.causeCounts;
    const depthByCause = isFiltered ? createEmptyCauseMap() : record.depthByCause;
    const deathsByZone = isFiltered ? createEmptyZoneMap() : record.deathsByZone;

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
  }, [record, activeDateFilter]);

  const handleCopyStats = async () => {
    const summary = formatPlaytestSummary(record, activeDateFilter);
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedStats(true);
      window.setTimeout(() => setCopiedStats(false), 1800);
    } catch {
      window.prompt('Copy your playtest stats:', summary);
    }
  };

  const handleReset = () => {
    if (isCloudRecord) return;
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    onResetGuest();
    setStatsDateFilter('all');
    setSelectedDetail(null);
    setExpandedRowKey(null);
    setConfirmReset(false);
  };

  const toggleDetail = (scopeKey: string, entry: RunBreakdownEntry, itemId: string) => {
    setSelectedDetail((prev) =>
      prev && prev.scopeKey === scopeKey && prev.itemId === itemId
        ? null
        : { scopeKey, entry, itemId }
    );
  };

  const renderDetailCard = (scopeKey: string, itemId?: string) => {
    if (!selectedDetail || selectedDetail.scopeKey !== scopeKey) return null;
    if (itemId !== undefined && selectedDetail.itemId !== itemId) return null;
    const { entry } = selectedDetail;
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
            aria-label="Close run details"
            onClick={() => setSelectedDetail(null)}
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
                    setSelectedDetail(null);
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
            <span className="death-detail-label">Gold Rush</span>
            <span className="death-detail-val" style={{ color: '#facc15' }}>
              {formatSecsCompact(entry.longestGoldRushSeconds)}
            </span>
          </div>
          <div className="death-detail-item">
            <span className="death-detail-label">Enlightened</span>
            <span className="death-detail-val" style={{ color: '#f472b6' }}>
              {formatSecsCompact(entry.longestEnlightenedSeconds)}
            </span>
          </div>
          <div
            className="death-detail-item"
            style={entry.score === undefined ? { gridColumn: '1 / -1' } : undefined}
          >
            <span className="death-detail-label">Time Sober</span>
            <span className="death-detail-val" style={{ color: '#cbd5e1' }}>
              <span>{formatSecsCompact(entry.soberSeconds)}</span>
              {entry.durationSeconds !== undefined && (
                <span className="death-detail-sub">
                  / {formatSecsCompact(entry.durationSeconds)}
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

  const visibleCauses = showZeroRows
    ? scopedStats.sortedCauses
    : scopedStats.sortedCauses.filter((c) => (scopedStats.causeCounts[c.cause] ?? 0) > 0);
  const visibleZones = showZeroRows
    ? ZONE_META
    : ZONE_META.filter((z) => (scopedStats.deathsByZone[z.zone] ?? 0) > 0);

  const allRunItems = useMemo(() => {
    const isFiltered = activeDateFilter !== 'all';
    const fromRecent = record.recentRuns
      .filter((r) => !isFiltered || (r.dateTag || toLocalDateTag(r.playedAt)) === activeDateFilter)
      .map((r) => ({ id: r.id, entry: runStatsToDetailEntry(r) }));

    if (!isFiltered) {
      return fromRecent;
    }

    const seenKeys = new Set(
      fromRecent.map((item) => `${item.entry.playedAt}|${item.entry.depthMeters}|${item.entry.cause}`)
    );
    const fromDeaths = scopedStats.deathLog
      .filter((d) => !seenKeys.has(`${d.playedAt}|${d.depthMeters}|${d.cause}`))
      .map((d, idx) => ({ id: `log-${d.playedAt}-${idx}`, entry: d }));

    return [...fromRecent, ...fromDeaths];
  }, [record.recentRuns, scopedStats.deathLog, activeDateFilter]);

  const visibleRunItems = allRunItems.slice(0, runsDisplayLimit);

  return (
    <div className="record-panel">
      <div className="record-summary-row">
        <span>{isCloudRecord && cloudHandle ? `@${cloudHandle} Record` : 'Guest Record'}</span>
        <span className="record-summary-meta">
          {record.totalRuns} runs • {record.totalEscapes} escapes
        </span>
      </div>

      <div className="stat-grid record-kpi-grid">
        <div className="stat-box">
          <div className="stat-label">Best Depth</div>
          <div className="stat-value" style={{ color: '#fbbf24' }}>
            {record.bestDepth}m
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Best Score</div>
          <div className="stat-value" style={{ color: '#34d399' }}>
            {record.bestScore.toLocaleString()}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Enlightened</div>
          <div className="stat-value" style={{ color: '#f472b6' }}>
            {record.bestEnlightenedSeconds.toFixed(1)}s
          </div>
        </div>
      </div>

      {record.totalRuns === 0 ? (
        <p className="guest-note" style={{ marginTop: 8 }}>
          No runs recorded yet. Grab your shovel and dive in!
        </p>
      ) : (
        <>
          <div className="stats-tab-row stats-tab-row--3" role="tablist" aria-label="Record view">
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'runs'}
              className={`stats-tab-btn ${subView === 'runs' ? 'active' : ''}`}
              onClick={() => {
                setSubView('runs');
                setSelectedDetail(null);
              }}
            >
              Recent Runs
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'cause'}
              className={`stats-tab-btn ${subView === 'cause' ? 'active' : ''}`}
              onClick={() => {
                setSubView('cause');
                setSelectedDetail(null);
              }}
            >
              By Cause
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'zone'}
              className={`stats-tab-btn ${subView === 'zone' ? 'active' : ''}`}
              onClick={() => {
                setSubView('zone');
                setSelectedDetail(null);
              }}
            >
              By Zone
            </button>
          </div>

          {subView === 'runs' && (
            <div className="run-history" style={{ marginTop: 8 }}>
              {visibleRunItems.length === 0 ? (
                <p className="guest-note" style={{ margin: 0 }}>
                  No runs recorded for this date filter.
                </p>
              ) : (
                visibleRunItems.map(({ id, entry }) => {
                  const tag = shortCauseTag(entry.cause);
                  const isSelected =
                    selectedDetail?.scopeKey === 'recent_runs' && selectedDetail.itemId === id;
                  return (
                    <div key={id} className="run-history-entry">
                      <button
                        type="button"
                        className={`run-row is-clickable ${isSelected ? 'is-selected' : ''}`}
                        aria-expanded={isSelected}
                        onClick={() => toggleDetail('recent_runs', entry, id)}
                      >
                        <span className="run-row-main">
                          <strong>{entry.depthMeters}m</strong>{' '}
                          <span style={{ color: tag.color, fontSize: 11 }}>• {tag.label}</span>
                        </span>
                        <span className="run-row-score">
                          {entry.score !== undefined ? `${entry.score.toLocaleString()} pts` : '—'}
                        </span>
                      </button>
                      {renderDetailCard('recent_runs', id)}
                    </div>
                  );
                })
              )}
              {allRunItems.length > runsDisplayLimit && (
                <button
                  type="button"
                  className="stats-mini-btn"
                  style={{ alignSelf: 'center', marginTop: 4 }}
                  onClick={() => setRunsDisplayLimit((n) => n + RUNS_PAGE_STEP)}
                >
                  Show More ({allRunItems.length - runsDisplayLimit} remaining)
                </button>
              )}
            </div>
          )}

          {subView === 'cause' && (
            <div className="death-breakdown">
              <div className="death-breakdown-header">
                <span>Deaths ({scopedStats.totalDeaths})</span>
                <button
                  type="button"
                  className="stats-mini-btn"
                  onClick={() => setShowZeroRows((v) => !v)}
                >
                  {showZeroRows ? 'Hide 0%' : 'Show All'}
                </button>
              </div>
              {visibleCauses.length === 0 ? (
                <p className="guest-note" style={{ margin: 0 }}>
                  No deaths recorded for this filter.
                </p>
              ) : (
                visibleCauses.map((item) => {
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
                  const isExpanded = expandedRowKey === rowKey;

                  return (
                    <div key={item.cause} className="death-stat-row">
                      <button
                        type="button"
                        className="death-stat-trigger"
                        disabled={entries.length === 0}
                        aria-expanded={isExpanded}
                        onClick={() => {
                          setExpandedRowKey(isExpanded ? null : rowKey);
                          setSelectedDetail(null);
                        }}
                      >
                        <div className="death-stat-top">
                          <span style={{ color: count > 0 ? '#e2e8f0' : '#94a3b8' }}>
                            {item.label}
                          </span>
                          <span className="death-stat-nums">
                            <strong style={{ color: count > 0 ? item.color : '#94a3b8' }}>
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
                      </button>

                      {isExpanded && entries.length > 0 && (
                        <div className="death-expanded-list">
                          <div className="death-height-chips">
                            {entries
                              .slice(0, chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT)
                              .map((entry, idx) => {
                                const chipId = `${entry.playedAt}-${idx}`;
                                const isSelected =
                                  selectedDetail?.scopeKey === rowKey &&
                                  selectedDetail.itemId === chipId;
                                return (
                                  <button
                                    key={chipId}
                                    type="button"
                                    className={`death-height-chip ${isSelected ? 'is-selected' : ''}`}
                                    style={{ borderColor: `${item.color}66`, color: '#e2e8f0' }}
                                    onClick={() => toggleDetail(rowKey, entry, chipId)}
                                  >
                                    {entry.depthMeters}m
                                  </button>
                                );
                              })}
                            {entries.length > (chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT) && (
                              <button
                                type="button"
                                className="death-height-more"
                                onClick={() =>
                                  setChipDisplayLimits((prev) => ({
                                    ...prev,
                                    [rowKey]: (prev[rowKey] ?? INITIAL_CHIPS_LIMIT) + INITIAL_CHIPS_LIMIT,
                                  }))
                                }
                              >
                                +{entries.length - (chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT)}{' '}
                                more
                              </button>
                            )}
                          </div>
                          {renderDetailCard(rowKey)}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {subView === 'zone' && (
            <div className="death-breakdown">
              <div className="death-breakdown-header">
                <span>Deaths by Stratum ({scopedStats.totalDeaths})</span>
                <button
                  type="button"
                  className="stats-mini-btn"
                  onClick={() => setShowZeroRows((v) => !v)}
                >
                  {showZeroRows ? 'Hide 0%' : 'Show All'}
                </button>
              </div>
              {visibleZones.length === 0 ? (
                <p className="guest-note" style={{ margin: 0 }}>
                  No deaths recorded for this filter.
                </p>
              ) : (
                visibleZones.map((z) => {
                  const rowKey = `zone:${z.zone}`;
                  const count = scopedStats.deathsByZone[z.zone] ?? 0;
                  const pct =
                    scopedStats.totalDeaths > 0
                      ? Math.round((count / scopedStats.totalDeaths) * 100)
                      : 0;
                  const entries = scopedStats.deathLog.filter((e) => e.stratum === z.zone);
                  const isExpanded = expandedRowKey === rowKey;

                  return (
                    <div key={z.zone} className="death-stat-row">
                      <button
                        type="button"
                        className="death-stat-trigger"
                        disabled={entries.length === 0}
                        aria-expanded={isExpanded}
                        onClick={() => {
                          setExpandedRowKey(isExpanded ? null : rowKey);
                          setSelectedDetail(null);
                        }}
                      >
                        <div className="death-stat-top">
                          <span style={{ color: count > 0 ? '#e2e8f0' : '#94a3b8' }}>
                            {z.label} <span className="death-stat-avg">({z.rangeLabel})</span>
                          </span>
                          <span className="death-stat-nums">
                            <strong style={{ color: count > 0 ? z.color : '#94a3b8' }}>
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
                      </button>

                      {isExpanded && entries.length > 0 && (
                        <div className="death-expanded-list">
                          <div className="death-height-chips">
                            {entries
                              .slice(0, chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT)
                              .map((entry, idx) => {
                                const tag = shortCauseTag(entry.cause);
                                const chipId = `${entry.playedAt}-${idx}`;
                                const isSelected =
                                  selectedDetail?.scopeKey === rowKey &&
                                  selectedDetail.itemId === chipId;
                                return (
                                  <button
                                    key={chipId}
                                    type="button"
                                    className={`death-height-chip ${isSelected ? 'is-selected' : ''}`}
                                    style={{ borderColor: `${tag.color}66` }}
                                    onClick={() => toggleDetail(rowKey, entry, chipId)}
                                  >
                                    <strong>{entry.depthMeters}m</strong>{' '}
                                    <span style={{ color: tag.color }}>{tag.label}</span>
                                  </button>
                                );
                              })}
                            {entries.length > (chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT) && (
                              <button
                                type="button"
                                className="death-height-more"
                                onClick={() =>
                                  setChipDisplayLimits((prev) => ({
                                    ...prev,
                                    [rowKey]: (prev[rowKey] ?? INITIAL_CHIPS_LIMIT) + INITIAL_CHIPS_LIMIT,
                                  }))
                                }
                              >
                                +{entries.length - (chipDisplayLimits[rowKey] ?? INITIAL_CHIPS_LIMIT)}{' '}
                                more
                              </button>
                            )}
                          </div>
                          {renderDetailCard(rowKey)}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {hasMoreRuns && onLoadMoreRuns && (
            <div className="record-pagination-bar">
              <span className="record-pagination-meta">
                Loaded {record.recentRuns.length} of {record.totalRuns} runs
              </span>
              <button
                type="button"
                className="stats-mini-btn accent"
                disabled={loadingMoreRuns}
                onClick={() => void onLoadMoreRuns()}
              >
                {loadingMoreRuns ? 'Loading…' : 'Load Older Runs'}
              </button>
            </div>
          )}

          <div className="record-tools-footer">
            <div className="stats-action-row">
              {availableDeathDates.length > 0 && (
                <select
                  className="stats-date-select"
                  aria-label="Filter runs and deaths by date"
                  value={activeDateFilter}
                  onChange={(e) => {
                    setStatsDateFilter(e.target.value);
                    setSelectedDetail(null);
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
              <button type="button" className="stats-mini-btn" onClick={handleCopyStats}>
                {copiedStats ? 'Copied!' : 'Export Summary'}
              </button>
            </div>
            {!isCloudRecord && (
              <button
                type="button"
                className={`stats-mini-btn ${confirmReset ? 'danger' : ''}`}
                onClick={handleReset}
              >
                {confirmReset ? 'Confirm Reset?' : 'Reset Local'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
