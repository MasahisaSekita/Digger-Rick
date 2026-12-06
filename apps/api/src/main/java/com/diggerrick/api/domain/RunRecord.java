package com.diggerrick.api.domain;

import java.time.Instant;

public record RunRecord(
    String runId,
    String userId,
    String displayName,
    String handle,
    int depthMeters,
    double durationSeconds,
    int obstaclesCleared,
    int coffinsSmashed,
    long score,
    int maxCombo,
    boolean escaped,
    int checkpointsReached,
    double longestEnlightenedSeconds,
    double longestGoldRushSeconds,
    double soberSeconds,
    StratumId endStratum,
    CauseOfEnd causeOfEnd,
    String playedAt,
    String dateTag,
    Instant submittedAt,
    boolean claimedFromGuest
) {}
