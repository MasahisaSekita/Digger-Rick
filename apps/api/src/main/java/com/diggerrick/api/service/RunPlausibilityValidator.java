package com.diggerrick.api.service;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.security.BearerTokenService;
import com.diggerrick.api.security.BearerTokenService.RunTokenClaims;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * Server-side sanity & anti-cheat verification aligned with Phase 1 game constants:
 * - Signed /runs/start runToken binds runId, player identity, and wall-clock start time
 * - 1m = 1 row (52px), 9 columns wide, normal terminal fall ~10.8 m/s, chained Gold Rush faster
 * - Escape hatches spawn every 200m (depth 200m, 400m...)
 * - Obstacles cleared & coffins smashed bounded by both depth geometry and active duration
 */
@Component
public class RunPlausibilityValidator {

  private static final double CHECKPOINT_INTERVAL_METERS = 200.0;
  private static final double MAX_SUSTAINED_DESCENT_M_PER_SEC = 36.0;
  private static final double BASE_DEPTH_ALLOWANCE_METERS = 18.0;
  private static final double WALL_CLOCK_STARTUP_GRACE_SECONDS = 5.0;

  private final BearerTokenService tokenService;
  private final ApiProperties properties;

  public RunPlausibilityValidator(BearerTokenService tokenService, ApiProperties properties) {
    this.tokenService = tokenService;
    this.properties = properties;
  }

  public void validateOrThrow(RunSubmissionRequest req) {
    validateOrThrow(req, null, Instant.now());
  }

  public void validateOrThrow(
      RunSubmissionRequest req, String authenticatedUserId, Instant now) {
    List<String> violations = new ArrayList<>();

    if (!Double.isFinite(req.durationSeconds()) || req.durationSeconds() < 0) {
      violations.add("durationSeconds must be finite and non-negative");
    }

    validateRunToken(req, authenticatedUserId, now, violations);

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

    long maxClearedByDepth = Math.max(40L, req.depthMeters() * 12L + 60L);
    long maxClearedByTime = Math.max(40L, Math.round(req.durationSeconds() * 28.0) + 50L);
    if (req.obstaclesCleared() > maxClearedByDepth || req.obstaclesCleared() > maxClearedByTime) {
      violations.add("obstaclesCleared exceeds plausible bounds for depth and duration");
    }

    long maxCoffinsByDepth = Math.max(10L, req.depthMeters() * 3L + 15L);
    long maxCoffinsByTime = Math.max(10L, Math.round(req.durationSeconds() * 4.0) + 12L);
    if (req.coffinsSmashed() > maxCoffinsByDepth || req.coffinsSmashed() > maxCoffinsByTime) {
      violations.add("coffinsSmashed exceeds plausible bounds for depth and duration");
    }

    checkTimer("longestEnlightenedSeconds", req.longestEnlightenedSeconds(), req.durationSeconds(), violations);
    checkTimer("longestGoldRushSeconds", req.longestGoldRushSeconds(), req.durationSeconds(), violations);
    checkTimer("soberSeconds", req.soberSeconds(), req.durationSeconds(), violations);

    long maxPlausibleCombo = Math.max(25L, req.obstaclesCleared() + (long) req.depthMeters() * 2L + 60L);
    if (req.maxCombo() > maxPlausibleCombo) {
      violations.add("maxCombo exceeds run progression bounds");
    }

    long basePlausibleScore =
        req.depthMeters() * 180L
            + req.obstaclesCleared() * 500L
            + req.coffinsSmashed() * 450L
            + Math.round(req.durationSeconds() * 320.0)
            + (req.escaped() ? 3000L + req.checkpointsReached() * 400L : 0L)
            + 5000L;
    long maxPlausibleScore =
        req.escaped() ? Math.round(basePlausibleScore * 1.25) : basePlausibleScore;
    if (req.score() > maxPlausibleScore) {
      violations.add("score exceeds plausible bounds for reported depth, clears, and duration");
    }

    Instant parsedPlayedAt = null;
    if (req.playedAt() != null && !req.playedAt().isBlank()) {
      try {
        parsedPlayedAt = Instant.parse(req.playedAt().trim());
        Instant maxFuture = now.plus(5, ChronoUnit.MINUTES);
        if (parsedPlayedAt.isAfter(maxFuture)) {
          violations.add("playedAt timestamp cannot be in the future");
        }
      } catch (Exception ex) {
        violations.add("playedAt must be valid ISO-8601 UTC timestamp");
      }
    }

    if (req.dateTag() != null && !req.dateTag().isBlank()) {
      try {
        LocalDate tagDate = LocalDate.parse(req.dateTag().trim());
        LocalDate referenceDate =
            (parsedPlayedAt != null ? parsedPlayedAt : now).atZone(ZoneOffset.UTC).toLocalDate();
        if (Math.abs(ChronoUnit.DAYS.between(referenceDate, tagDate)) > 1) {
          violations.add("dateTag must be within 1 calendar day of playedAt");
        }
      } catch (Exception ex) {
        violations.add("dateTag must be valid YYYY-MM-DD");
      }
    }

    if (!violations.isEmpty()) {
      throw new PlausibilityViolationException(violations);
    }
  }

  private void validateRunToken(
      RunSubmissionRequest req,
      String authenticatedUserId,
      Instant now,
      List<String> violations) {
    String rawToken = req.runToken();
    boolean required = properties.antiCheat().requireRunToken();
    if (rawToken == null || rawToken.isBlank()) {
      if (required) {
        violations.add("valid runToken from /runs/start is required");
      }
      return;
    }

    Optional<RunTokenClaims> decoded = tokenService.verifyRunToken(rawToken.trim());
    if (decoded.isEmpty()) {
      violations.add("runToken is invalid or expired");
      return;
    }

    RunTokenClaims claims = decoded.get();
    if (!claims.runId().equals(req.id() != null ? req.id().trim() : "")) {
      violations.add("runToken does not match submitted run id");
    }

    if (claims.userId() != null && !claims.userId().equals(authenticatedUserId)) {
      violations.add("runToken belongs to a different player");
    }

    if (req.playedAt() != null && !req.playedAt().isBlank()) {
      try {
        Instant played = Instant.parse(req.playedAt().trim());
        Instant earliestAllowed = Instant.ofEpochMilli(claims.issuedAtMillis()).minusSeconds(60);
        if (played.isBefore(earliestAllowed)) {
          violations.add("playedAt cannot predate run start token");
        }
      } catch (Exception ignored) {
        // Format violation already recorded above
      }
    }

    double wallElapsedSeconds = Math.max(0.0, (now.toEpochMilli() - claims.issuedAtMillis()) / 1000.0);
    if (Double.isFinite(req.durationSeconds())
        && req.durationSeconds() > wallElapsedSeconds + WALL_CLOCK_STARTUP_GRACE_SECONDS) {
      violations.add("durationSeconds exceeds elapsed wall-clock time since run start");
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
