package com.diggerrick.api;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
        .andExpect(jsonPath("$.code", is("RATE_LIMITED")));
  }
}
