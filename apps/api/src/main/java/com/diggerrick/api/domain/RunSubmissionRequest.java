package com.diggerrick.api.domain;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Mirrors RunStats from apps/web/src/game/types.ts for run submissions & guest-run claims. */
public record RunSubmissionRequest(
    @NotBlank @Size(max = 80) String id,
    @Min(0) @Max(100_000) int depthMeters,
    @Min(0) @Max(86_400) double durationSeconds,
    @Min(0) @Max(250_000) int obstaclesCleared,
    @Min(0) @Max(25_000) int coffinsSmashed,
    @Min(0) @Max(10_000_000) long score,
    @Min(1) @Max(10_000) int maxCombo,
    boolean escaped,
    @Min(0) @Max(1_000) int checkpointsReached,
    @Min(0) @Max(86_400) Double longestEnlightenedSeconds,
    @Min(0) @Max(86_400) Double longestGoldRushSeconds,
    @Min(0) @Max(86_400) Double soberSeconds,
    StratumId endStratum,
    @NotNull CauseOfEnd causeOfEnd,
    @Size(max = 220) String endQuip,
    @Size(max = 48) String playedAt,
    @Pattern(regexp = "^$|\\d{4}-\\d{2}-\\d{2}$", message = "dateTag must be YYYY-MM-DD")
        String dateTag,
    @Size(max = 512) String runToken
) {}
