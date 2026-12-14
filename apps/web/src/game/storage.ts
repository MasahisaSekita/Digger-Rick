import { getStratumForDepth } from './constants';
import type { ApiRunRecord, PlayerStatsResponse } from './apiClient';
import type {
  AudioSettings,
  CauseOfEnd,
  ControlMode,
  DeathLogEntry,
  GuestProfile,
  RunStats,
  StratumId,
} from './types';

const STORAGE_KEY = 'digger_rick_guest_v1';
const CONTROL_MODE_KEY = 'digger_rick_control_mode_v1';
const AUDIO_SETTINGS_KEY = 'digger_rick_audio_v1';
const MAX_RECENT_RUNS = 8;
const MAX_DEATH_LOG = 500;

export function toLocalDateTag(isoOrDate?: string | Date): string {
  if (!isoOrDate) return '';
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) {
    return typeof isoOrDate === 'string' ? isoOrDate.slice(0, 10) : '';
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function finiteNonNeg(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function buildDeathLogEntry(run: RunStats, stratum: StratumId): DeathLogEntry {
  const dateTag = run.dateTag || toLocalDateTag(run.playedAt);
  return {
    depthMeters: run.depthMeters,
    cause: run.causeOfEnd as Exclude<CauseOfEnd, 'escaped'>,
    stratum,
    playedAt: run.playedAt,
    ...(dateTag ? { dateTag } : {}),
    durationSeconds: finiteNonNeg(run.durationSeconds),
    longestGoldRushSeconds: finiteNonNeg(run.longestGoldRushSeconds),
    longestEnlightenedSeconds: finiteNonNeg(run.longestEnlightenedSeconds),
    soberSeconds: finiteNonNeg(run.soberSeconds),
    score: finiteNonNeg(run.score),
  };
}

const ALL_CAUSES: readonly CauseOfEnd[] = [
  'dynamite',
  'tar_fire',
  'spotlight',
  'tommy_gun',
  'cave_in',
  'steam_pipe',
  'falling_rubble',
  'digworm',
  'lizard_shot',
  'spider_shock',
  'bile_spider',
  'escaped',
];

const ALL_ZONES: readonly StratumId[] = [
  'topsoil',
  'clay_mains',
  'crypts',
  'bedrock',
  'ancient_ruins',
  'hollow_earth',
  'infernal_core',
  'flesh_abyss',
  'alien_station',
];

export const DEATH_CAUSE_META: ReadonlyArray<{
  cause: Exclude<CauseOfEnd, 'escaped'>;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  { cause: 'dynamite', label: 'TNT Blast', shortLabel: 'TNT', color: '#ef4444' },
  { cause: 'tar_fire', label: 'Hellfire Tar', shortLabel: 'Tar Fire', color: '#f97316' },
  { cause: 'spotlight', label: 'Spotlight', shortLabel: 'Spotlight', color: '#facc15' },
  { cause: 'tommy_gun', label: 'Tommy Gun (Lawn)', shortLabel: 'Tommy Gun', color: '#fb7185' },
  { cause: 'cave_in', label: 'Hit Squad', shortLabel: 'Hit Squad', color: '#f97316' },
  { cause: 'steam_pipe', label: 'Steam Pipe', shortLabel: 'Steam', color: '#38bdf8' },
  { cause: 'falling_rubble', label: 'Falling Gravel', shortLabel: 'Gravel', color: '#94a3b8' },
  { cause: 'digworm', label: 'Digworm', shortLabel: 'Digworm', color: '#f43f5e' },
  { cause: 'lizard_shot', label: 'Lizard Blaster', shortLabel: 'Lizard Shot', color: '#22c55e' },
  { cause: 'spider_shock', label: 'Clockwork Spider', shortLabel: 'Spider Shock', color: '#06b6d4' },
  { cause: 'bile_spider', label: 'Bile Spider', shortLabel: 'Bile Spider', color: '#eab308' },
];

export const ZONE_META: ReadonlyArray<{
  zone: StratumId;
  label: string;
  rangeLabel: string;
  color: string;
}> = [
  { zone: 'topsoil', label: 'Graveyard Loam', rangeLabel: '0–59m', color: '#b46936' },
  { zone: 'clay_mains', label: 'Clay & Mains', rangeLabel: '60–159m', color: '#ea7c4e' },
  { zone: 'crypts', label: 'Forgotten Crypts', rangeLabel: '160–299m', color: '#94a3b8' },
  { zone: 'bedrock', label: 'Deep Bedrock', rangeLabel: '300–459m', color: '#a855f7' },
  { zone: 'ancient_ruins', label: 'Buried Civilization', rangeLabel: 'Cycle 460m+', color: '#eab308' },
  { zone: 'hollow_earth', label: 'Hollow Earth', rangeLabel: 'Cycle 460m+', color: '#2dd4bf' },
  { zone: 'infernal_core', label: 'Infernal Core', rangeLabel: 'Cycle 460m+', color: '#f87171' },
  { zone: 'flesh_abyss', label: 'The Flesh Abyss', rangeLabel: 'Cycle 460m+', color: '#fb7185' },
  { zone: 'alien_station', label: 'Reptilian Xeno-Station', rangeLabel: 'Cycle 460m+', color: '#38bdf8' },
];

export function createEmptyCauseMap(): Record<CauseOfEnd, number> {
  return {
    dynamite: 0,
    tar_fire: 0,
    spotlight: 0,
    tommy_gun: 0,
    cave_in: 0,
    steam_pipe: 0,
    falling_rubble: 0,
    digworm: 0,
    lizard_shot: 0,
    spider_shock: 0,
    bile_spider: 0,
    escaped: 0,
  };
}

export function createEmptyZoneMap(): Record<StratumId, number> {
  return {
    topsoil: 0,
    clay_mains: 0,
    crypts: 0,
    bedrock: 0,
    ancient_ruins: 0,
    hollow_earth: 0,
    infernal_core: 0,
    flesh_abyss: 0,
    alien_station: 0,
  };
}

function createDefaultProfile(): GuestProfile {
  return {
    bestDepth: 0,
    bestScore: 0,
    bestEnlightenedSeconds: 0,
    totalRuns: 0,
    totalEscapes: 0,
    causeCounts: createEmptyCauseMap(),
    depthByCause: createEmptyCauseMap(),
    deathsByZone: createEmptyZoneMap(),
    deathLog: [],
    recentRuns: [],
    latestClaimableRun: null,
  };
}

function normalizeCauseMap(
  raw: Partial<Record<CauseOfEnd, number>> | undefined
): Record<CauseOfEnd, number> {
  const map = createEmptyCauseMap();
  if (!raw) return map;
  for (const cause of ALL_CAUSES) {
    const val = raw[cause];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      map[cause] = val;
    }
  }
  return map;
}

function normalizeZoneMap(
  raw: Partial<Record<StratumId, number>> | undefined
): Record<StratumId, number> {
  const map = createEmptyZoneMap();
  if (!raw) return map;
  for (const zone of ALL_ZONES) {
    const val = raw[zone];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      map[zone] = val;
    }
  }
  return map;
}

function isDeathCause(cause: unknown): cause is Exclude<CauseOfEnd, 'escaped'> {
  return (
    cause === 'dynamite' ||
    cause === 'tar_fire' ||
    cause === 'spotlight' ||
    cause === 'tommy_gun' ||
    cause === 'cave_in' ||
    cause === 'steam_pipe' ||
    cause === 'falling_rubble' ||
    cause === 'digworm' ||
    cause === 'lizard_shot' ||
    cause === 'spider_shock' ||
    cause === 'bile_spider'
  );
}

function normalizeDeathLog(raw: unknown): DeathLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: DeathLogEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<DeathLogEntry>;
    if (typeof e.depthMeters !== 'number' || !isDeathCause(e.cause)) continue;
    const stratum =
      e.stratum && ALL_ZONES.includes(e.stratum)
        ? e.stratum
        : getStratumForDepth(e.depthMeters);
    const playedAt = typeof e.playedAt === 'string' ? e.playedAt : '';
    const dateTag =
      typeof e.dateTag === 'string' && e.dateTag.trim().length > 0
        ? e.dateTag.trim()
        : toLocalDateTag(playedAt);
    valid.push({
      depthMeters: e.depthMeters,
      cause: e.cause,
      stratum,
      playedAt,
      ...(dateTag ? { dateTag } : {}),
      durationSeconds: finiteNonNeg(e.durationSeconds),
      longestGoldRushSeconds: finiteNonNeg(e.longestGoldRushSeconds),
      longestEnlightenedSeconds: finiteNonNeg(e.longestEnlightenedSeconds),
      soberSeconds: finiteNonNeg(e.soberSeconds),
      score: finiteNonNeg(e.score),
    });
    if (valid.length >= MAX_DEATH_LOG) break;
  }
  return valid;
}

export function loadGuestProfile(): GuestProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<GuestProfile>;
    const recentRuns = Array.isArray(parsed.recentRuns)
      ? parsed.recentRuns.slice(0, MAX_RECENT_RUNS)
      : [];

    let causeCounts: Record<CauseOfEnd, number>;
    let depthByCause: Record<CauseOfEnd, number>;
    if (parsed.causeCounts) {
      causeCounts = normalizeCauseMap(parsed.causeCounts);
      depthByCause = normalizeCauseMap(parsed.depthByCause);
    } else {
      // Backfill existing guest saves created before lifetime cause tracking was added
      causeCounts = createEmptyCauseMap();
      depthByCause = createEmptyCauseMap();
      for (const run of recentRuns) {
        if (run?.causeOfEnd && ALL_CAUSES.includes(run.causeOfEnd)) {
          causeCounts[run.causeOfEnd] += 1;
          depthByCause[run.causeOfEnd] += typeof run.depthMeters === 'number' ? run.depthMeters : 0;
        }
      }
    }

    let deathsByZone: Record<StratumId, number>;
    let deathLog: DeathLogEntry[];
    if (parsed.deathsByZone || Array.isArray(parsed.deathLog)) {
      deathsByZone = normalizeZoneMap(parsed.deathsByZone);
      deathLog = normalizeDeathLog(parsed.deathLog).map((entry) => {
        if (entry.durationSeconds !== undefined) return entry;
        const match = recentRuns.find(
          (r) =>
            r &&
            r.playedAt === entry.playedAt &&
            r.depthMeters === entry.depthMeters &&
            r.causeOfEnd === entry.cause
        );
        if (!match) return entry;
        return {
          ...entry,
          durationSeconds: finiteNonNeg(match.durationSeconds),
          longestGoldRushSeconds: finiteNonNeg(match.longestGoldRushSeconds),
          longestEnlightenedSeconds: finiteNonNeg(match.longestEnlightenedSeconds),
          soberSeconds: finiteNonNeg(match.soberSeconds),
          score: finiteNonNeg(match.score),
        };
      });
    } else {
      // Backfill zone counts and exact death heights from recentRuns for older saves
      deathsByZone = createEmptyZoneMap();
      deathLog = [];
      for (const run of recentRuns) {
        if (!run?.escaped && isDeathCause(run?.causeOfEnd) && typeof run.depthMeters === 'number') {
          const stratum =
            run.endStratum && ALL_ZONES.includes(run.endStratum)
              ? run.endStratum
              : getStratumForDepth(run.depthMeters);
          deathsByZone[stratum] += 1;
          deathLog.push(buildDeathLogEntry(run, stratum));
        }
      }
    }

    const backfilledEnlightened = recentRuns.reduce(
      (max, r) =>
        typeof r?.longestEnlightenedSeconds === 'number' && r.longestEnlightenedSeconds > max
          ? r.longestEnlightenedSeconds
          : max,
      0
    );

    return {
      bestDepth: typeof parsed.bestDepth === 'number' ? parsed.bestDepth : 0,
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestEnlightenedSeconds:
        typeof parsed.bestEnlightenedSeconds === 'number' &&
        Number.isFinite(parsed.bestEnlightenedSeconds) &&
        parsed.bestEnlightenedSeconds >= 0
          ? Math.max(parsed.bestEnlightenedSeconds, backfilledEnlightened)
          : backfilledEnlightened,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      totalEscapes: typeof parsed.totalEscapes === 'number' ? parsed.totalEscapes : 0,
      causeCounts,
      depthByCause,
      deathsByZone,
      deathLog,
      recentRuns,
      latestClaimableRun: parsed.latestClaimableRun ?? null,
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveGuestRun(run: RunStats): GuestProfile {
  const profile = loadGuestProfile();
  const causeCounts = { ...profile.causeCounts };
  const depthByCause = { ...profile.depthByCause };
  const deathsByZone = { ...profile.deathsByZone };
  let deathLog = profile.deathLog;

  causeCounts[run.causeOfEnd] = (causeCounts[run.causeOfEnd] ?? 0) + 1;
  depthByCause[run.causeOfEnd] = (depthByCause[run.causeOfEnd] ?? 0) + run.depthMeters;

  if (!run.escaped && isDeathCause(run.causeOfEnd)) {
    const stratum =
      run.endStratum && ALL_ZONES.includes(run.endStratum)
        ? run.endStratum
        : getStratumForDepth(run.depthMeters);
    deathsByZone[stratum] = (deathsByZone[stratum] ?? 0) + 1;
    deathLog = [buildDeathLogEntry(run, stratum), ...profile.deathLog].slice(0, MAX_DEATH_LOG);
  }

  const updated: GuestProfile = {
    bestDepth: Math.max(profile.bestDepth, run.depthMeters),
    bestScore: Math.max(profile.bestScore, run.score),
    bestEnlightenedSeconds: Number(
      Math.max(profile.bestEnlightenedSeconds, run.longestEnlightenedSeconds ?? 0).toFixed(1)
    ),
    totalRuns: profile.totalRuns + 1,
    totalEscapes: profile.totalEscapes + (run.escaped ? 1 : 0),
    causeCounts,
    depthByCause,
    deathsByZone,
    deathLog,
    recentRuns: [run, ...profile.recentRuns].slice(0, MAX_RECENT_RUNS),
    latestClaimableRun: run,
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }

  return updated;
}

export function attachGuestRunToken(runId: string, runToken: string): void {
  if (!runId || !runToken) return;
  try {
    const profile = loadGuestProfile();
    let changed = false;
    const recentRuns = profile.recentRuns.map((r) => {
      if (r.id === runId && r.runToken !== runToken) {
        changed = true;
        return { ...r, runToken };
      }
      return r;
    });
    const latestClaimableRun =
      profile.latestClaimableRun && profile.latestClaimableRun.id === runId
        ? { ...profile.latestClaimableRun, runToken }
        : profile.latestClaimableRun;
    if (profile.latestClaimableRun?.id === runId) {
      changed = true;
    }
    if (changed) {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...profile, recentRuns, latestClaimableRun })
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearGuestProfile(): GuestProfile {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createDefaultProfile();
}

export function cloudStatsToRecordProfile(stats: PlayerStatsResponse): GuestProfile {
  const causeCounts = normalizeCauseMap(stats.causeCounts);
  const depthByCause = normalizeCauseMap(stats.depthByCause);
  const deathsByZone = normalizeZoneMap(stats.deathsByZone);

  const recentRuns: RunStats[] = (stats.recentRuns ?? []).map((r: ApiRunRecord) => ({
    id: r.runId,
    depthMeters: r.depthMeters,
    durationSeconds: r.durationSeconds,
    obstaclesCleared: r.obstaclesCleared,
    coffinsSmashed: r.coffinsSmashed,
    score: r.score,
    maxCombo: r.maxCombo,
    escaped: r.escaped,
    checkpointsReached: r.checkpointsReached,
    longestEnlightenedSeconds: r.longestEnlightenedSeconds,
    longestGoldRushSeconds: r.longestGoldRushSeconds,
    soberSeconds: r.soberSeconds,
    endStratum: r.endStratum,
    causeOfEnd: r.causeOfEnd,
    playedAt: r.playedAt,
    dateTag: r.dateTag || toLocalDateTag(r.playedAt),
  }));

  const deathLog: DeathLogEntry[] = recentRuns
    .filter((r): r is RunStats & { causeOfEnd: Exclude<CauseOfEnd, 'escaped'> } =>
      isDeathCause(r.causeOfEnd)
    )
    .map((r) =>
      buildDeathLogEntry(
        r,
        r.endStratum && ALL_ZONES.includes(r.endStratum)
          ? r.endStratum
          : getStratumForDepth(r.depthMeters)
      )
    );

  return {
    bestDepth: stats.bestDepth ?? 0,
    bestScore: stats.bestScore ?? 0,
    bestEnlightenedSeconds: stats.bestEnlightenedSeconds ?? 0,
    totalRuns: stats.totalRuns ?? 0,
    totalEscapes: stats.totalEscapes ?? 0,
    causeCounts,
    depthByCause,
    deathsByZone,
    deathLog,
    recentRuns,
    latestClaimableRun: null,
  };
}

export function formatPlaytestSummary(profile: GuestProfile, dateFilter = 'all'): string {
  const isFiltered = Boolean(dateFilter && dateFilter !== 'all');
  const scopedEntries = isFiltered
    ? profile.deathLog.filter((e) => (e.dateTag || toLocalDateTag(e.playedAt)) === dateFilter)
    : profile.deathLog;

  const causeCounts = isFiltered ? createEmptyCauseMap() : profile.causeCounts;
  const depthByCause = isFiltered ? createEmptyCauseMap() : profile.depthByCause;
  const deathsByZone = isFiltered ? createEmptyZoneMap() : profile.deathsByZone;

  if (isFiltered) {
    for (const entry of scopedEntries) {
      causeCounts[entry.cause] += 1;
      depthByCause[entry.cause] += entry.depthMeters;
      deathsByZone[entry.stratum] += 1;
    }
  }

  const totalDeaths = DEATH_CAUSE_META.reduce(
    (sum, item) => sum + (causeCounts[item.cause] ?? 0),
    0
  );
  const shortCause = (cause: Exclude<CauseOfEnd, 'escaped'>) =>
    DEATH_CAUSE_META.find((m) => m.cause === cause)?.shortLabel ?? cause;

  const filterSuffix = isFiltered ? ` | Date: ${dateFilter}` : '';
  const lines = [
    `Digger Rick Playtest Stats (${profile.totalRuns} runs | Best: ${profile.bestDepth}m, ${profile.bestScore.toLocaleString()} pts, Enlightened ${profile.bestEnlightenedSeconds.toFixed(1)}s | Escapes: ${profile.totalEscapes}${filterSuffix})`,
    `Deaths by Cause (${totalDeaths}):`,
  ];

  const sorted = [...DEATH_CAUSE_META].sort(
    (a, b) => (causeCounts[b.cause] ?? 0) - (causeCounts[a.cause] ?? 0)
  );

  for (const item of sorted) {
    const count = causeCounts[item.cause] ?? 0;
    const pct = totalDeaths > 0 ? Math.round((count / totalDeaths) * 100) : 0;
    const avgDepth =
      count > 0 ? Math.round((depthByCause[item.cause] ?? 0) / count) : null;
    lines.push(
      avgDepth !== null
        ? `- ${item.label}: ${count} (${pct}%, avg ${avgDepth}m)`
        : `- ${item.label}: 0 (0%)`
    );
  }

  lines.push(`Deaths by Zone (${totalDeaths}):`);
  for (const z of ZONE_META) {
    const count = deathsByZone[z.zone] ?? 0;
    const pct = totalDeaths > 0 ? Math.round((count / totalDeaths) * 100) : 0;
    const zoneEntries = scopedEntries.filter((e) => e.stratum === z.zone);
    const heightsText =
      zoneEntries.length > 0
        ? ` — ${zoneEntries
            .slice(0, 12)
            .map((e) => `${e.depthMeters}m ${shortCause(e.cause)}`)
            .join(', ')}${zoneEntries.length > 12 ? `, +${zoneEntries.length - 12} more` : ''}`
        : '';
    lines.push(`- ${z.label} (${z.rangeLabel}): ${count} (${pct}%)${heightsText}`);
  }

  return lines.join('\n');
}

export function loadControlMode(): ControlMode {
  try {
    const raw = window.localStorage.getItem(CONTROL_MODE_KEY);
    if (raw === 'keyboard' || raw === 'mouse_keyboard') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'keyboard';
}

export function saveControlMode(mode: ControlMode): void {
  try {
    window.localStorage.setItem(CONTROL_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function clampUnitVolume(v: unknown, fallback = 1): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        muted: Boolean(parsed.muted),
        masterVolume: clampUnitVolume(parsed.masterVolume, 1),
        musicVolume: clampUnitVolume(parsed.musicVolume, 0.85),
        sfxVolume: clampUnitVolume(parsed.sfxVolume, 1),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    muted: false,
    masterVolume: 1,
    musicVolume: 0.85,
    sfxVolume: 1,
  };
}

export function saveAudioSettings(settings: AudioSettings): void {
  const normalized: AudioSettings = {
    muted: Boolean(settings.muted),
    masterVolume: clampUnitVolume(settings.masterVolume, 1),
    musicVolume: clampUnitVolume(settings.musicVolume, 0.85),
    sfxVolume: clampUnitVolume(settings.sfxVolume, 1),
  };
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors
  }
}
