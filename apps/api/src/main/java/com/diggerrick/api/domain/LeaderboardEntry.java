package com.diggerrick.api.domain;

public record LeaderboardEntry(
    int rank,
    String runId,
    String userId,
    String handle,
    String displayName,
    int depthMeters,
    long score,
    double durationSeconds,
    boolean escaped,
    CauseOfEnd causeOfEnd,
    StratumId endStratum,
    double longestEnlightenedSeconds,
    String dateTag,
    String playedAt
) {}
