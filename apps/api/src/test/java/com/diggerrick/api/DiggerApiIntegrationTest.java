package com.diggerrick.api;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(
    properties = {
      "digger.auth.allow-dev-headers=true",
      "digger.anti-cheat.require-run-token=false"
    })
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class DiggerApiIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;

  @Test
  void healthEndpointWorksPublicly() throws Exception {
    mockMvc
        .perform(get("/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status", is("ok")))
        .andExpect(jsonPath("$.service", is("digger-rick-api")));
  }

  @Test
  void submitRunsPopulateStatsLeaderboardsAndGuestClaimIsIdempotent() throws Exception {
    // 1. Reject unauthenticated /me/stats
    mockMvc.perform(get("/me/stats")).andExpect(status().isUnauthorized());

    // 2. Reject implausible run
    mockMvc
        .perform(
            post("/runs")
                .header("X-Dev-User", "alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "bad-1",
                      "depthMeters": 900,
                      "durationSeconds": 2.0,
                      "obstaclesCleared": 1,
                      "coffinsSmashed": 0,
                      "score": 100,
                      "maxCombo": 1,
                      "escaped": false,
                      "checkpointsReached": 0,
                      "causeOfEnd": "dynamite"
                    }
                    """))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code", is("PLAUSIBILITY_REJECTED")));

    // 3. Submit valid run for alice
    mockMvc
        .perform(
            post("/runs")
                .header("X-Dev-User", "alice")
                .header("X-Dev-Name", "Alice Diggs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "run-alice-1",
                      "depthMeters": 212,
                      "durationSeconds": 48.5,
                      "obstaclesCleared": 40,
                      "coffinsSmashed": 3,
                      "score": 8450,
                      "maxCombo": 9,
                      "escaped": true,
                      "checkpointsReached": 1,
                      "longestEnlightenedSeconds": 11.2,
                      "soberSeconds": 25.0,
                      "endStratum": "crypts",
                      "causeOfEnd": "escaped",
                      "playedAt": "2026-12-06T00:30:00Z",
                      "dateTag": "2026-12-06"
                    }
                    """))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.userId", is("alice")))
        .andExpect(jsonPath("$.score", is(8450)));

    // Duplicate runId blocked
    mockMvc
        .perform(
            post("/runs")
                .header("X-Dev-User", "alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "run-alice-1",
                      "depthMeters": 212,
                      "durationSeconds": 48.5,
                      "obstaclesCleared": 40,
                      "coffinsSmashed": 3,
                      "score": 8450,
                      "maxCombo": 9,
                      "escaped": true,
                      "checkpointsReached": 1,
                      "causeOfEnd": "escaped"
                    }
                    """))
        .andExpect(status().isConflict());

    // 4. Claim a guest run onto alice & verify idempotency
    String guestPayload =
        """
        {
          "id": "guest-run-99",
          "depthMeters": 118,
          "durationSeconds": 33.2,
          "obstaclesCleared": 22,
          "coffinsSmashed": 2,
          "score": 4120,
          "maxCombo": 5,
          "escaped": false,
          "checkpointsReached": 0,
          "longestEnlightenedSeconds": 6.4,
          "endStratum": "clay_mains",
          "causeOfEnd": "cave_in",
          "playedAt": "2026-12-06T00:15:00Z",
          "dateTag": "2026-12-06"
        }
        """;

    mockMvc
        .perform(
            post("/me/claim-guest")
                .header("X-Dev-User", "alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content(guestPayload))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalRuns", is(2)))
        .andExpect(jsonPath("$.totalEscapes", is(1)))
        .andExpect(jsonPath("$.bestDepth", is(212)));

    // Repeating same guest claim should not double count
    mockMvc
        .perform(
            post("/me/claim-guest")
                .header("X-Dev-User", "alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content(guestPayload))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalRuns", is(2)));

    // 5. Global & Daily leaderboards show both runs ordered by score
    mockMvc
        .perform(get("/leaderboard?scope=daily&dateTag=2026-12-06"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasSize(2)))
        .andExpect(jsonPath("$[0].rank", is(1)))
        .andExpect(jsonPath("$[0].runId", is("run-alice-1")))
        .andExpect(jsonPath("$[1].runId", is("guest-run-99")));
  }

  @Test
  void friendingWorkflowEnablesFriendStatsAndFriendsLeaderboard() throws Exception {
    // Provision alice, bob, charlie and submit runs for bob & charlie
    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"handle\":\"digger_alice\",\"displayName\":\"Alice\"}"))
        .andExpect(status().isOk());

    mockMvc
        .perform(
            post("/runs")
                .header("X-Dev-User", "bob")
                .header("X-Dev-Name", "Bobby Shovels")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "run-bob-1",
                      "depthMeters": 175,
                      "durationSeconds": 40.0,
                      "obstaclesCleared": 30,
                      "coffinsSmashed": 4,
                      "score": 6100,
                      "maxCombo": 6,
                      "escaped": false,
                      "checkpointsReached": 0,
                      "endStratum": "crypts",
                      "causeOfEnd": "dynamite"
                    }
                    """))
        .andExpect(status().isCreated());

    mockMvc
        .perform(
            post("/runs")
                .header("X-Dev-User", "charlie")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "run-charlie-1",
                      "depthMeters": 310,
                      "durationSeconds": 65.0,
                      "obstaclesCleared": 60,
                      "coffinsSmashed": 5,
                      "score": 14200,
                      "maxCombo": 12,
                      "escaped": false,
                      "checkpointsReached": 1,
                      "endStratum": "bedrock",
                      "causeOfEnd": "tar_fire"
                    }
                    """))
        .andExpect(status().isCreated());

    // Fetch Bob's friendCode
    MvcResult bobOverview =
        mockMvc
            .perform(get("/friends").header("X-Dev-User", "bob"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.myFriendCode", containsString("RICK-")))
            .andReturn();
    JsonNode bobJson = objectMapper.readTree(bobOverview.getResponse().getContentAsString());
    String bobFriendCode = bobJson.get("myFriendCode").asText();

    // Non-friend stats blocked (403 Forbidden)
    mockMvc
        .perform(get("/friends/bob/stats").header("X-Dev-User", "alice"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code", is("NOT_FRIENDS")));

    // Alice invites Bob by friend code
    MvcResult inviteRes =
        mockMvc
            .perform(
                post("/friends/requests")
                    .header("X-Dev-User", "alice")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"target\":\"" + bobFriendCode + "\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status", is("PENDING")))
            .andReturn();
    String requestId =
        objectMapper
            .readTree(inviteRes.getResponse().getContentAsString())
            .get("friendshipId")
            .asText();

    // Bob sees incoming request and accepts it
    mockMvc
        .perform(get("/friends").header("X-Dev-User", "bob"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.incomingRequests", hasSize(1)))
        .andExpect(jsonPath("$.incomingRequests[0].peerHandle", is("digger_alice")));

    mockMvc
        .perform(post("/friends/requests/" + requestId + "/accept").header("X-Dev-User", "bob"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status", is("ACCEPTED")));

    // Alice can now see Bob's summary in /friends and full stats in /friends/bob/stats
    mockMvc
        .perform(get("/friends").header("X-Dev-User", "alice"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.friends", hasSize(1)))
        .andExpect(jsonPath("$.friends[0].bestDepth", is(175)))
        .andExpect(jsonPath("$.friends[0].bestScore", is(6100)));

    mockMvc
        .perform(get("/friends/bob/stats").header("X-Dev-User", "alice"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.userId", is("bob")))
        .andExpect(jsonPath("$.causeCounts.dynamite", is(1)))
        .andExpect(jsonPath("$.deathsByZone.crypts", is(1)));

    // Friends leaderboard returns Bob's run only (excludes non-friend Charlie)
    mockMvc
        .perform(get("/leaderboard?scope=friends").header("X-Dev-User", "alice"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasSize(1)))
        .andExpect(jsonPath("$[0].userId", is("bob")));

    // Removing friend revokes stats access
    mockMvc
        .perform(delete("/friends/bob").header("X-Dev-User", "alice"))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(get("/friends/bob/stats").header("X-Dev-User", "alice"))
        .andExpect(status().isForbidden());
  }

  @Test
  void updateProfileRejectsEmptyPayloadAndRateLimitsSpam() throws Exception {
    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "spammer")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code", is("VALIDATION_ERROR")));

    for (int i = 0; i < 19; i++) {
      mockMvc
          .perform(
              put("/me/profile")
                  .header("X-Dev-User", "spammer")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"handle\":\"spam_user\",\"displayName\":\"Spam User\"}"))
          .andExpect(status().isOk());
    }

    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "spammer")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"handle\":\"spam_user\",\"displayName\":\"Spam User\"}"))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().exists("Retry-After"))
        .andExpect(jsonPath("$.code", is("RATE_LIMITED")));
  }

  @Test
  void enforcesPayloadCapMediaTypeReadRateLimitsAndJsonEdgeErrors() throws Exception {
    // 1. Oversized payload (> 64 KB) rejected cleanly with 413
    String oversized = "{\"handle\":\"big\",\"displayName\":\"" + "a".repeat(70_000) + "\"}";
    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "edge_tester")
                .contentType(MediaType.APPLICATION_JSON)
                .content(oversized))
        .andExpect(status().isPayloadTooLarge())
        .andExpect(jsonPath("$.code", is("PAYLOAD_TOO_LARGE")));

    // 2. Non-JSON Content-Type rejected cleanly with 415
    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "edge_tester")
                .contentType(MediaType.TEXT_PLAIN)
                .content("{\"handle\":\"edge_ok\"}"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code", is("UNSUPPORTED_MEDIA_TYPE")));

    // 3. Unknown route & wrong method return structured JSON 404 / 405
    mockMvc
        .perform(get("/nonexistent-endpoint").header("X-Dev-User", "edge_tester"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code", is("NOT_FOUND")));

    mockMvc
        .perform(post("/health").header("X-Dev-User", "edge_tester"))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(jsonPath("$.code", is("METHOD_NOT_ALLOWED")));

    // 4. Read endpoints enforce 60 req/min limit with Retry-After header
    for (int i = 0; i < 60; i++) {
      mockMvc
          .perform(get("/leaderboard?scope=global").header("X-Dev-User", "read_spammer"))
          .andExpect(status().isOk());
    }
    mockMvc
        .perform(get("/leaderboard?scope=global").header("X-Dev-User", "read_spammer"))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().exists("Retry-After"))
        .andExpect(jsonPath("$.code", is("RATE_LIMITED")));
  }

  @Test
  void concurrentEndpointSpamDeduplicatesRunsClaimsProfilesAndFriendRequests() throws Exception {
    // 1. Concurrent duplicate POST /runs with identical run.id: exactly 1 succeeds, rest get 409
    String runPayload =
        """
        {
          "id": "concurrent-run-1",
          "depthMeters": 140,
          "durationSeconds": 35.0,
          "obstaclesCleared": 24,
          "coffinsSmashed": 2,
          "score": 5200,
          "maxCombo": 6,
          "escaped": false,
          "checkpointsReached": 0,
          "endStratum": "clay_mains",
          "causeOfEnd": "dynamite"
        }
        """;
    List<Integer> runStatuses =
        runConcurrently(
            8,
            () ->
                mockMvc
                    .perform(
                        post("/runs")
                            .header("X-Dev-User", "concurrent_alice")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(runPayload))
                    .andReturn()
                    .getResponse()
                    .getStatus());
    assertEquals(1L, runStatuses.stream().filter(s -> s == 201).count());
    assertEquals(7L, runStatuses.stream().filter(s -> s == 409).count());

    // 2. Concurrent POST /me/claim-guest on the same guest run is idempotent (increments totalRuns once)
    String claimPayload =
        """
        {
          "id": "concurrent-guest-claim-1",
          "depthMeters": 95,
          "durationSeconds": 24.0,
          "obstaclesCleared": 14,
          "coffinsSmashed": 1,
          "score": 2800,
          "maxCombo": 4,
          "escaped": false,
          "checkpointsReached": 0,
          "endStratum": "clay_mains",
          "causeOfEnd": "cave_in"
        }
        """;
    List<Integer> claimStatuses =
        runConcurrently(
            8,
            () ->
                mockMvc
                    .perform(
                        post("/me/claim-guest")
                            .header("X-Dev-User", "concurrent_alice")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(claimPayload))
                    .andReturn()
                    .getResponse()
                    .getStatus());
    assertEquals(8L, claimStatuses.stream().filter(s -> s == 200).count());

    mockMvc
        .perform(get("/me/stats").header("X-Dev-User", "concurrent_alice"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalRuns", is(2)));

    // 3. Concurrent friend request spam between alice & bob creates only 1 pending request
    mockMvc
        .perform(
            put("/me/profile")
                .header("X-Dev-User", "concurrent_bob")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"handle\":\"conc_bob\",\"displayName\":\"Concurrent Bob\"}"))
        .andExpect(status().isOk());

    List<Integer> inviteStatuses =
        runConcurrently(
            8,
            () ->
                mockMvc
                    .perform(
                        post("/friends/requests")
                            .header("X-Dev-User", "concurrent_alice")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"target\":\"@conc_bob\"}"))
                    .andReturn()
                    .getResponse()
                    .getStatus());
    assertEquals(1L, inviteStatuses.stream().filter(s -> s == 201).count());
    assertEquals(7L, inviteStatuses.stream().filter(s -> s == 409).count());

    MvcResult bobOverview =
        mockMvc
            .perform(get("/friends").header("X-Dev-User", "concurrent_bob"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.incomingRequests", hasSize(1)))
            .andReturn();
    String requestId =
        objectMapper
            .readTree(bobOverview.getResponse().getContentAsString())
            .get("incomingRequests")
            .get(0)
            .get("requestId")
            .asText();

    // 4. Concurrent double-accept on the same request produces 1 accepted friendship cleanly
    List<Integer> acceptStatuses =
        runConcurrently(
            6,
            () ->
                mockMvc
                    .perform(
                        post("/friends/requests/" + requestId + "/accept")
                            .header("X-Dev-User", "concurrent_bob"))
                    .andReturn()
                    .getResponse()
                    .getStatus());
    assertEquals(6L, acceptStatuses.stream().filter(s -> s == 200).count());

    mockMvc
        .perform(get("/friends").header("X-Dev-User", "concurrent_bob"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.friends", hasSize(1)));

    // 5. Friend mutation endpoints enforce rate limiting past 30 req/min
    for (int i = 0; i < 22; i++) {
      mockMvc
          .perform(
              post("/friends/requests")
                  .header("X-Dev-User", "concurrent_alice")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"target\":\"@conc_bob\"}"))
          .andExpect(status().isConflict());
    }
    mockMvc
        .perform(
            post("/friends/requests")
                .header("X-Dev-User", "concurrent_alice")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"target\":\"@conc_bob\"}"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code", is("RATE_LIMITED")));
  }

  @Test
  void myStatsStaysCompactWhileMyRunsPaginatesFullHistoryAcrossDates() throws Exception {
    java.time.Instant now = java.time.Instant.now();
    java.time.LocalDate todayUtc = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
    String oldDate = todayUtc.minusDays(5).toString();
    String recentDate = todayUtc.toString();

    // Submit 2 older runs followed by 13 newer runs -> 15 total (> 12 profile cache)
    for (int i = 1; i <= 15; i++) {
      boolean isOld = i <= 2;
      String dateTag = isOld ? oldDate : recentDate;
      String playedAt =
          isOld
              ? java.time.Instant.now().minus(5, java.time.temporal.ChronoUnit.DAYS).plusSeconds(i).toString()
              : now.minusSeconds((20 - i) * 10L).toString();
      String payload =
          String.format(
              """
              {
                "id": "history-run-%d",
                "depthMeters": %d,
                "durationSeconds": 30.0,
                "obstaclesCleared": 20,
                "coffinsSmashed": 1,
                "score": %d,
                "maxCombo": 4,
                "escaped": false,
                "checkpointsReached": 0,
                "endStratum": "clay_mains",
                "causeOfEnd": "dynamite",
                "playedAt": "%s",
                "dateTag": "%s"
              }
              """,
              i, 80 + i, 2000 + i * 100, playedAt, dateTag);

      mockMvc
          .perform(
              post("/runs")
                  .header("X-Dev-User", "history_user")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(payload))
          .andExpect(status().isCreated());
    }

    // /me/stats keeps profile payload compact (12 recentRuns + lifetime totals)
    mockMvc
        .perform(get("/me/stats").header("X-Dev-User", "history_user"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalRuns", is(15)))
        .andExpect(jsonPath("$.recentRuns", hasSize(12)));

    // /me/runs paginates cleanly: page 1 (6), page 2 (6), page 3 (3 -> hasMore=false)
    MvcResult p1 =
        mockMvc
            .perform(get("/me/runs?limit=6").header("X-Dev-User", "history_user"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items", hasSize(6)))
            .andExpect(jsonPath("$.hasMore", is(true)))
            .andExpect(jsonPath("$.items[0].dateTag", is(recentDate)))
            .andReturn();
    String cursor1 = objectMapper.readTree(p1.getResponse().getContentAsString()).get("nextCursor").asText();

    MvcResult p2 =
        mockMvc
            .perform(get("/me/runs?limit=6&cursor=" + cursor1).header("X-Dev-User", "history_user"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items", hasSize(6)))
            .andExpect(jsonPath("$.hasMore", is(true)))
            .andReturn();
    String cursor2 = objectMapper.readTree(p2.getResponse().getContentAsString()).get("nextCursor").asText();

    mockMvc
        .perform(get("/me/runs?limit=6&cursor=" + cursor2).header("X-Dev-User", "history_user"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items", hasSize(3)))
        .andExpect(jsonPath("$.hasMore", is(false)))
        .andExpect(jsonPath("$.items[2].dateTag", is(oldDate)));

    mockMvc
        .perform(get("/me/runs?cursor=not-a-valid-cursor").header("X-Dev-User", "history_user"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code", is("INVALID_PAYLOAD")));
  }

  private static List<Integer> runConcurrently(int threads, Callable<Integer> task)
      throws Exception {
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    CountDownLatch ready = new CountDownLatch(threads);
    CountDownLatch go = new CountDownLatch(1);
    List<Future<Integer>> futures = new ArrayList<>(threads);
    for (int i = 0; i < threads; i++) {
      futures.add(
          pool.submit(
              () -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return task.call();
              }));
    }
    ready.await(5, TimeUnit.SECONDS);
    go.countDown();
    List<Integer> statuses = new ArrayList<>(threads);
    for (Future<Integer> future : futures) {
      statuses.add(future.get(10, TimeUnit.SECONDS));
    }
    pool.shutdownNow();
    return statuses;
  }
}
