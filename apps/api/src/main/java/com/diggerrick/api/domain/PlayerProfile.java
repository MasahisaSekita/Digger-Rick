package com.diggerrick.api.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

public class PlayerProfile {
  private final String userId;
  private String handle;
  private String displayName;
  private String friendCode;
  private int bestDepth;
  private long bestScore;
  private double bestEnlightenedSeconds;
  private int totalRuns;
  private int totalEscapes;
  private final Map<CauseOfEnd, Integer> causeCounts = new EnumMap<>(CauseOfEnd.class);
  private final Map<CauseOfEnd, Long> depthByCause = new EnumMap<>(CauseOfEnd.class);
  private final Map<StratumId, Integer> deathsByZone = new EnumMap<>(StratumId.class);
  private final List<RunRecord> recentRuns = new ArrayList<>();
  private Instant updatedAt = Instant.now();
  private long version;

  public PlayerProfile(String userId, String handle, String displayName, String friendCode) {
    this.userId = userId;
    this.handle = handle;
    this.displayName = displayName;
    this.friendCode = friendCode;
    for (CauseOfEnd cause : CauseOfEnd.values()) {
      causeCounts.put(cause, 0);
      depthByCause.put(cause, 0L);
    }
    for (StratumId stratum : StratumId.values()) {
      deathsByZone.put(stratum, 0);
    }
  }

  public String getUserId() {
    return userId;
  }

  public String getHandle() {
    return handle;
  }

  public void setHandle(String handle) {
    this.handle = handle;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public String getFriendCode() {
    return friendCode;
  }

  public void setFriendCode(String friendCode) {
    this.friendCode = friendCode;
  }

  public int getBestDepth() {
    return bestDepth;
  }

  public long getBestScore() {
    return bestScore;
  }

  public double getBestEnlightenedSeconds() {
    return bestEnlightenedSeconds;
  }

  public int getTotalRuns() {
    return totalRuns;
  }

  public int getTotalEscapes() {
    return totalEscapes;
  }

  public Map<CauseOfEnd, Integer> getCauseCounts() {
    return causeCounts;
  }

  public Map<CauseOfEnd, Long> getDepthByCause() {
    return depthByCause;
  }

  public Map<StratumId, Integer> getDeathsByZone() {
    return deathsByZone;
  }

  public List<RunRecord> getRecentRuns() {
    return recentRuns;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public long getVersion() {
    return version;
  }

  public void setVersion(long version) {
    this.version = Math.max(0L, version);
  }

  public void recordRun(RunRecord run) {
    totalRuns++;
    if (run.escaped()) {
      totalEscapes++;
    } else {
      StratumId zone = run.endStratum() != null ? run.endStratum() : StratumId.inferFromDepth(run.depthMeters());
      deathsByZone.merge(zone, 1, Integer::sum);
    }
    causeCounts.merge(run.causeOfEnd(), 1, Integer::sum);
    depthByCause.merge(run.causeOfEnd(), (long) run.depthMeters(), Long::sum);

    if (run.depthMeters() > bestDepth) {
      bestDepth = run.depthMeters();
    }
    if (run.score() > bestScore) {
      bestScore = run.score();
    }
    if (run.longestEnlightenedSeconds() > bestEnlightenedSeconds) {
      bestEnlightenedSeconds = run.longestEnlightenedSeconds();
    }

    recentRuns.add(0, run);
    if (recentRuns.size() > 12) {
      recentRuns.subList(12, recentRuns.size()).clear();
    }
    updatedAt = Instant.now();
  }

  public void restoreStats(
      int bestDepth,
      long bestScore,
      double bestEnlightenedSeconds,
      int totalRuns,
      int totalEscapes,
      Map<CauseOfEnd, Integer> causeCounts,
      Map<CauseOfEnd, Long> depthByCause,
      Map<StratumId, Integer> deathsByZone,
      List<RunRecord> recentRuns,
      Instant updatedAt) {
    this.bestDepth = bestDepth;
    this.bestScore = bestScore;
    this.bestEnlightenedSeconds = bestEnlightenedSeconds;
    this.totalRuns = totalRuns;
    this.totalEscapes = totalEscapes;
    if (causeCounts != null) {
      this.causeCounts.putAll(causeCounts);
    }
    if (depthByCause != null) {
      this.depthByCause.putAll(depthByCause);
    }
    if (deathsByZone != null) {
      this.deathsByZone.putAll(deathsByZone);
    }
    if (recentRuns != null) {
      this.recentRuns.clear();
      this.recentRuns.addAll(recentRuns);
    }
    if (updatedAt != null) {
      this.updatedAt = updatedAt;
    }
  }
}
