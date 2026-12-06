package com.diggerrick.api.service;

import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.RunSubmissionRequest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Server-side sanity & anti-cheat verification aligned with Phase 1 game constants:
 * - 1m = 1 row (52px), normal terminal fall ~10.8 m/s, chained Gold Rush faster
 * - Escape hatches spawn every 200m (depth 200m, 400m...)
 * - Enlightened / Gold Rush / Sober sub-timers cannot exceed total run duration
 */
@Component
public class RunPlausibilityValidator {

  private static final double CHECKPOINT_INTERVAL_METERS = 200.0;
  private static final double MAX_SUSTAINED_DESCENT_M_PER_SEC = 36.0;
  private static final double BASE_DEPTH_ALLOWANCE_METERS = 18.0;

  public void validateOrThrow(RunSubmissionRequest req) {
    List<String> violations = new ArrayList<>();

    if (!Double.isFinite(req.durationSeconds()) || req.durationSeconds() < 0) {
      violations.add("durationSeconds must be finite and non-negative");
    }

    if (req.escaped() && req.causeOfEnd() != CauseOfEnd.ESCAPED) {
      violations.add("escaped runs must report causeOfEnd='escaped'");
    }
    if (!req.escaped() && req.causeOfEnd() == CauseOfEnd.ESCAPED) {
      violations.add("causeOfEnd='escaped' requires escaped=true");
    }

    if (req.escaped()) {
      if (req.depthMeters() < 195) {
        violations.add("cannot escape before reaching the first 200m escape hatch");
      }
      if (req.checkpointsReached() < 1) {
        violations.add("escaped run must have reached at least 1 checkpoint");
      }
      if (req.durationSeconds() < 6.0) {
        violations.add("escaped run duration is impossibly short");
      }
    }

    if (req.depthMeters() > 0 && req.durationSeconds() < 0.25) {
      violations.add("depthMeters > 0 requires durationSeconds >= 0.25");
    }

    int maxPossibleCheckpoints = (int) Math.floor((req.depthMeters() + 10.0) / CHECKPOINT_INTERVAL_METERS);
    if (req.checkpointsReached() > maxPossibleCheckpoints) {
      violations.add("checkpointsReached exceeds depth milestones");
    }

    double maxPlausibleDepth = BASE_DEPTH_ALLOWANCE_METERS + req.durationSeconds() * MAX_SUSTAINED_DESCENT_M_PER_SEC;
    if (req.depthMeters() > maxPlausibleDepth) {
      violations.add("depthMeters exceeds maximum plausible descent rate for run duration");
    }

    checkTimer("longestEnlightenedSeconds", req.longestEnlightenedSeconds(), req.durationSeconds(), violations);
    checkTimer("longestGoldRushSeconds", req.longestGoldRushSeconds(), req.durationSeconds(), violations);
    checkTimer("soberSeconds", req.soberSeconds(), req.durationSeconds(), violations);

    long maxPlausibleCombo = Math.max(25L, req.obstaclesCleared() + (long) req.depthMeters() * 2L + 60L);
    if (req.maxCombo() > maxPlausibleCombo) {
      violations.add("maxCombo exceeds run progression bounds");
    }

    long maxPlausibleScore =
        req.depthMeters() * 180L
            + req.obstaclesCleared() * 500L
            + req.coffinsSmashed() * 450L
            + Math.round(req.durationSeconds() * 320.0)
            + (req.escaped() ? 3000L + req.checkpointsReached() * 400L : 0L)
            + 5000L;
    if (req.score() > maxPlausibleScore) {
      violations.add("score exceeds plausible bounds for reported depth, clears, and duration");
    }

    if (req.playedAt() != null && !req.playedAt().isBlank()) {
      try {
        Instant played = Instant.parse(req.playedAt().trim());
        Instant maxFuture = Instant.now().plus(5, ChronoUnit.MINUTES);
        if (played.isAfter(maxFuture)) {
          violations.add("playedAt timestamp cannot be in the future");
        }
      } catch (Exception ex) {
        violations.add("playedAt must be valid ISO-8601 UTC timestamp");
      }
    }

    if (!violations.isEmpty()) {
      throw new PlausibilityViolationException(violations);
    }
  }

  private void checkTimer(String name, Double value, double durationSeconds, List<String> violations) {
    if (value == null) return;
    if (!Double.isFinite(value) || value < 0) {
      violations.add(name + " must be finite and non-negative");
      return;
    }
    if (value > durationSeconds + 1.0) {
      violations.add(name + " cannot exceed run durationSeconds");
    }
  }
}
