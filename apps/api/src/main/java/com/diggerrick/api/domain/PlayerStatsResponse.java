package com.diggerrick.api.domain;

import java.util.List;
import java.util.Map;

public record PlayerStatsResponse(
    String userId,
    String handle,
    String displayName,
    String friendCode,
    int bestDepth,
    long bestScore,
    double bestEnlightenedSeconds,
    int totalRuns,
    int totalEscapes,
    Map<CauseOfEnd, Integer> causeCounts,
    Map<CauseOfEnd, Long> depthByCause,
    Map<StratumId, Integer> deathsByZone,
    List<RunRecord> recentRuns
) {
  public static PlayerStatsResponse fromProfile(PlayerProfile p) {
    return fromProfile(p, p.getRecentRuns());
  }

  public static PlayerStatsResponse fromProfile(PlayerProfile p, List<RunRecord> recentRuns) {
    return new PlayerStatsResponse(
        p.getUserId(),
        p.getHandle(),
        p.getDisplayName(),
        p.getFriendCode(),
        p.getBestDepth(),
        p.getBestScore(),
        p.getBestEnlightenedSeconds(),
        p.getTotalRuns(),
        p.getTotalEscapes(),
        Map.copyOf(p.getCauseCounts()),
        Map.copyOf(p.getDepthByCause()),
        Map.copyOf(p.getDeathsByZone()),
        List.copyOf(recentRuns != null ? recentRuns : p.getRecentRuns())
    );
  }
}
