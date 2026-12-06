package com.diggerrick.api.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.domain.StratumId;
import org.junit.jupiter.api.Test;

class RunPlausibilityValidatorTest {

  private final RunPlausibilityValidator validator = new RunPlausibilityValidator();

  @Test
  void acceptsLegitimateDeepEscapeRun() {
    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "run-legit-1",
            402,
            88.4,
            142,
            9,
            18_450,
            14,
            true,
            2,
            16.5,
            10.0,
            41.0,
            StratumId.BEDROCK,
            CauseOfEnd.ESCAPED,
            "Out through the drain!",
            "2026-12-06T01:00:00Z",
            "2026-12-06");

    assertDoesNotThrow(() -> validator.validateOrThrow(req));
  }

  @Test
  void rejectsImpossibleDescentRate() {
    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "run-speedhack",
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
            null);

    PlausibilityViolationException ex =
        assertThrows(PlausibilityViolationException.class, () -> validator.validateOrThrow(req));
    assertTrue(
        ex.getReasons().stream().anyMatch(r -> r.contains("descent rate")),
        "Expected descent rate violation, got: " + ex.getReasons());
  }

  @Test
  void rejectsEscapeBeforeFirstHatch() {
    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "run-early-escape",
            85,
            24.0,
            15,
            1,
            2_100,
            2,
            true,
            0,
            0.0,
            0.0,
            24.0,
            StratumId.CLAY_MAINS,
            CauseOfEnd.ESCAPED,
            null,
            null,
            null);

    PlausibilityViolationException ex =
        assertThrows(PlausibilityViolationException.class, () -> validator.validateOrThrow(req));
    assertTrue(ex.getReasons().stream().anyMatch(r -> r.contains("200m escape hatch")));
  }

  @Test
  void rejectsInflatedScoreAndSubTimers() {
    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "run-scorehack",
            50,
            10.0,
            5,
            0,
            950_000,
            3,
            false,
            0,
            22.0,
            0.0,
            10.0,
            StratumId.TOPSOIL,
            CauseOfEnd.SPOTLIGHT,
            null,
            null,
            null);

    PlausibilityViolationException ex =
        assertThrows(PlausibilityViolationException.class, () -> validator.validateOrThrow(req));
    assertTrue(ex.getReasons().size() >= 2);
  }
}
