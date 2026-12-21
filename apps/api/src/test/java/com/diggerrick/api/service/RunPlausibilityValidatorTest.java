package com.diggerrick.api.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.security.BearerTokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

class RunPlausibilityValidatorTest {

  private final ApiProperties props =
      new ApiProperties(
          "0.1.0",
          List.of("http://localhost:5173"),
          25,
          100,
          new ApiProperties.AuthProperties(false, "0123456789abcdef0123456789abcdef", 3600L),
          new ApiProperties.AntiCheatProperties(true),
          new ApiProperties.RateLimitProperties(true, 20, 30));
  private final BearerTokenService tokenService =
      new BearerTokenService(props, new ObjectMapper());
  private final RunPlausibilityValidator validator =
      new RunPlausibilityValidator(tokenService, props);

  @Test
  void acceptsLegitimateDeepEscapeRunWithValidElapsedRunToken() {
    Instant now = Instant.now();
    Instant startedAt = now.minusSeconds(120);
    String token = tokenService.issueRunToken("run-legit-1", "usr_1", startedAt);

    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "run-legit-1",
            482,
            110.4,
            1083,
            78,
            489_124,
            14,
            false,
            2,
            41.3,
            14.0,
            41.0,
            StratumId.BEDROCK,
            CauseOfEnd.DYNAMITE,
            "Thirty years of digging...",
            now.minusSeconds(1).toString(),
            LocalDate.ofInstant(now, ZoneOffset.UTC).toString(),
            token);

    assertDoesNotThrow(() -> validator.validateOrThrow(req, "usr_1", now));
  }

  @Test
  void rejectsMissingInvalidMismatchedAndTimeSkippedRunTokens() {
    Instant now = Instant.now();

    RunSubmissionRequest missingToken =
        new RunSubmissionRequest(
            "run-no-token",
            50,
            15.0,
            40,
            2,
            1_200,
            2,
            false,
            0,
            0.0,
            0.0,
            15.0,
            StratumId.TOPSOIL,
            CauseOfEnd.SPOTLIGHT,
            null,
            null,
            null,
            null);

    PlausibilityViolationException missingEx =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(missingToken, null, now));
    assertTrue(missingEx.getReasons().stream().anyMatch(r -> r.contains("runToken")));

    // Auth bearer token cannot be substituted for a run token
    String authToken = tokenService.issueToken("usr_1", "Rick");
    RunSubmissionRequest wrongTypeToken =
        new RunSubmissionRequest(
            "run-wrong-typ",
            50,
            15.0,
            40,
            2,
            1_200,
            2,
            false,
            0,
            0.0,
            0.0,
            15.0,
            StratumId.TOPSOIL,
            CauseOfEnd.SPOTLIGHT,
            null,
            null,
            null,
            authToken);
    assertThrows(
        PlausibilityViolationException.class,
        () -> validator.validateOrThrow(wrongTypeToken, "usr_1", now));

    // Trying to submit 3000s run only 2 seconds after /runs/start must fail
    String freshToken = tokenService.issueRunToken("run-fast-clock", "usr_1", now.minusSeconds(2));
    RunSubmissionRequest instantSevenMillion =
        new RunSubmissionRequest(
            "run-fast-clock",
            10_000,
            3_000.0,
            10_000,
            200,
            7_000_000,
            20,
            false,
            10,
            0.0,
            0.0,
            3_000.0,
            StratumId.INFERNAL_CORE,
            CauseOfEnd.TOMMY_GUN,
            null,
            null,
            null,
            freshToken);

    PlausibilityViolationException clockEx =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(instantSevenMillion, "usr_1", now));
    assertTrue(clockEx.getReasons().stream().anyMatch(r -> r.contains("wall-clock")));

    // Another user cannot claim usr_1's run token
    String usr1Token = tokenService.issueRunToken("run-owner", "usr_1", now.minusSeconds(30));
    RunSubmissionRequest stolenReq =
        new RunSubmissionRequest(
            "run-owner",
            40,
            20.0,
            30,
            1,
            900,
            2,
            false,
            0,
            0.0,
            0.0,
            20.0,
            StratumId.TOPSOIL,
            CauseOfEnd.TOMMY_GUN,
            null,
            null,
            null,
            usr1Token);
    PlausibilityViolationException ownerEx =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(stolenReq, "usr_2", now));
    assertTrue(ownerEx.getReasons().stream().anyMatch(r -> r.contains("different player")));
  }

  @Test
  void rejectsImpossibleDescentRateAndInflatedClearsOrCoffins() {
    Instant now = Instant.now();
    String token = tokenService.issueRunToken("run-inflated", null, now.minusSeconds(300));

    RunSubmissionRequest speedHack =
        new RunSubmissionRequest(
            "run-inflated",
            900,
            3.0,
            10,
            0,
            1_200,
            1,
            false,
            0,
            0.0,
            0.0,
            3.0,
            StratumId.INFERNAL_CORE,
            CauseOfEnd.DYNAMITE,
            null,
            null,
            null,
            token);
    PlausibilityViolationException ex =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(speedHack, null, now));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("descent rate")));

    // 120s run cannot clear 15,000 obstacles or smash 5,000 coffins to farm 7M score
    RunSubmissionRequest inflatedClears =
        new RunSubmissionRequest(
            "run-inflated",
            400,
            120.0,
            15_000,
            5_000,
            7_000_000,
            50,
            false,
            2,
            0.0,
            0.0,
            120.0,
            StratumId.CRYPTS,
            CauseOfEnd.TAR_FIRE,
            null,
            null,
            null,
            token);
    PlausibilityViolationException clearsEx =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(inflatedClears, null, now));
    assertTrue(clearsEx.getReasons().stream().anyMatch(r -> r.contains("obstaclesCleared")));
    assertTrue(clearsEx.getReasons().stream().anyMatch(r -> r.contains("coffinsSmashed")));
  }

  @Test
  void rejectsEscapeBeforeFirstHatchAndInflatedSubTimers() {
    Instant now = Instant.now();
    String token = tokenService.issueRunToken("run-early", null, now.minusSeconds(30));

    RunSubmissionRequest earlyEscape =
        new RunSubmissionRequest(
            "run-early",
            85,
            24.0,
            15,
            1,
            2_100,
            2,
            true,
            0,
            35.0,
            0.0,
            24.0,
            StratumId.CLAY_MAINS,
            CauseOfEnd.ESCAPED,
            null,
            null,
            null,
            token);

    PlausibilityViolationException ex =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(earlyEscape, null, now));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("200m escape hatch")));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("longestEnlightenedSeconds")));
  }

  @Test
  void acceptsEscapedRunWith125xFinalScoreMultiplier() {
    Instant now = Instant.now();
    Instant startedAt = now.minusSeconds(130);
    String token = tokenService.issueRunToken("run-esc-125x", "usr_1", startedAt);

    // Base score ceiling for 400m/600 clears/20 coffins/110s = 421,600; 1.25x = 527,000
    RunSubmissionRequest escapedBoosted =
        new RunSubmissionRequest(
            "run-esc-125x",
            400,
            110.0,
            600,
            20,
            515_000,
            12,
            true,
            2,
            25.0,
            10.0,
            50.0,
            StratumId.BEDROCK,
            CauseOfEnd.ESCAPED,
            null,
            now.minusSeconds(1).toString(),
            LocalDate.ofInstant(now, ZoneOffset.UTC).toString(),
            token);

    assertDoesNotThrow(() -> validator.validateOrThrow(escapedBoosted, "usr_1", now));
  }

  @Test
  void acceptsNewMonsterDeathCauses() {
    assertEquals(CauseOfEnd.DIGWORM, CauseOfEnd.fromWire("digworm"));
    assertEquals(CauseOfEnd.LIZARD_SHOT, CauseOfEnd.fromWire("lizard_shot"));
    assertEquals(CauseOfEnd.SPIDER_SHOCK, CauseOfEnd.fromWire("spider_shock"));
    assertEquals(CauseOfEnd.BILE_SPIDER, CauseOfEnd.fromWire("bile_spider"));
    assertEquals("digworm", CauseOfEnd.DIGWORM.wireValue());
    assertEquals("lizard_shot", CauseOfEnd.LIZARD_SHOT.wireValue());
    assertEquals("spider_shock", CauseOfEnd.SPIDER_SHOCK.wireValue());
    assertEquals("bile_spider", CauseOfEnd.BILE_SPIDER.wireValue());

    Instant now = Instant.now();
    String token = tokenService.issueRunToken("run-worm-1", "usr_1", now.minusSeconds(120));
    RunSubmissionRequest wormRun =
        new RunSubmissionRequest(
            "run-worm-1",
            520,
            100.0,
            240,
            8,
            18_000,
            7,
            false,
            2,
            15.0,
            10.0,
            60.0,
            StratumId.INFERNAL_CORE,
            CauseOfEnd.DIGWORM,
            null,
            now.minusSeconds(1).toString(),
            LocalDate.ofInstant(now, ZoneOffset.UTC).toString(),
            token);
    assertDoesNotThrow(() -> validator.validateOrThrow(wormRun, "usr_1", now));
  }

  @Test
  void rejectsTamperedDateTagAndBackdatedPlayedAtWhileAllowingTimezoneOffset() {
    Instant now = Instant.parse("2026-12-21T00:30:00Z");
    String token = tokenService.issueRunToken("run-tz-1", "usr_1", now.minusSeconds(60));

    // +14h local timezone dateTag ("2026-12-21") or -12h ("2026-12-20") within +/- 1 day is allowed
    RunSubmissionRequest validTzOffset =
        new RunSubmissionRequest(
            "run-tz-1",
            50,
            20.0,
            30,
            1,
            1_200,
            2,
            false,
            0,
            0.0,
            0.0,
            20.0,
            StratumId.TOPSOIL,
            CauseOfEnd.DYNAMITE,
            null,
            now.minusSeconds(5).toString(),
            "2026-12-20",
            token);
    assertDoesNotThrow(() -> validator.validateOrThrow(validTzOffset, "usr_1", now));

    // Forged old dateTag & backdated playedAt before runToken issuedAt must fail
    RunSubmissionRequest tampered =
        new RunSubmissionRequest(
            "run-tz-1",
            50,
            20.0,
            30,
            1,
            1_200,
            2,
            false,
            0,
            0.0,
            0.0,
            20.0,
            StratumId.TOPSOIL,
            CauseOfEnd.DYNAMITE,
            null,
            now.minusSeconds(600).toString(),
            "2026-12-10",
            token);
    PlausibilityViolationException ex =
        assertThrows(
            PlausibilityViolationException.class,
            () -> validator.validateOrThrow(tampered, "usr_1", now));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("dateTag")));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("predate run start token")));
  }
}
