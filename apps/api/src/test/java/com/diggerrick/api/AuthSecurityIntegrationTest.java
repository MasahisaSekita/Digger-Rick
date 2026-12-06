package com.diggerrick.api;

import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.diggerrick.api.domain.UserAccount;
import com.diggerrick.api.repository.UserAccountRepository;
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

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class AuthSecurityIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private UserAccountRepository userAccountRepository;

  @Test
  void devHeadersAreRejectedByDefaultAndSignupRequiresSaltedNonEmptyPasswordAndConfirm()
      throws Exception {
    // Dev headers must NOT work when digger.auth.allow-dev-headers=false (default)
    mockMvc
        .perform(get("/me/stats").header("X-Dev-User", "spoofed"))
        .andExpect(status().isUnauthorized());

    // Empty or whitespace-only password rejected
    mockMvc
        .perform(
            post("/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "username": "rick1",
                      "displayName": "Rick",
                      "password": "   ",
                      "confirmPassword": "   "
                    }
                    """))
        .andExpect(status().isBadRequest());

    // Mismatched confirmPassword rejected
    mockMvc
        .perform(
            post("/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "username": "rick1",
                      "password": "1234",
                      "confirmPassword": "1235"
                    }
                    """))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code", is("PASSWORD_MISMATCH")));

    // Simple numbers-only password works & stores unique salted PBKDF2 hash
    MvcResult res1 =
        mockMvc
            .perform(
                post("/auth/signup")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {
                          "username": "rick_num",
                          "displayName": "Numeric Rick",
                          "password": "12345",
                          "confirmPassword": "12345"
                        }
                        """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.token", notNullValue()))
            .andExpect(jsonPath("$.handle", is("rick_num")))
            .andExpect(jsonPath("$.displayName", is("Numeric Rick")))
            .andReturn();

    // Second user with identical simple password gets a different random salt/hash
    mockMvc
        .perform(
            post("/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "username": "rick_letters",
                      "password": "12345",
                      "confirmPassword": "12345"
                    }
                    """))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.handle", is("rick_letters")));

    UserAccount acct1 = userAccountRepository.findByUsername("rick_num").orElseThrow();
    UserAccount acct2 = userAccountRepository.findByUsername("rick_letters").orElseThrow();
    assertNotEquals("12345", acct1.passwordHash());
    assertNotEquals(acct1.passwordHash(), acct2.passwordHash());
    assertTrue(acct1.passwordHash().length() > 40);

    // Duplicate username blocked (case-insensitive)
    mockMvc
        .perform(
            post("/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "username": "RICK_NUM",
                      "password": "lettersonly",
                      "confirmPassword": "lettersonly"
                    }
                    """))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code", is("USERNAME_TAKEN")));

    // Bearer token returned from signup authorizes protected routes
    JsonNode json1 = objectMapper.readTree(res1.getResponse().getContentAsString());
    String token1 = json1.get("token").asText();
    mockMvc
        .perform(get("/me/stats").header("Authorization", "Bearer " + token1))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.handle", is("rick_num")))
        .andExpect(jsonPath("$.displayName", is("Numeric Rick")));

    // Tampered token rejected
    mockMvc
        .perform(get("/me/stats").header("Authorization", "Bearer " + token1 + "tamper"))
        .andExpect(status().isUnauthorized());

    // Wrong password rejected with 401
    mockMvc
        .perform(
            post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"rick_num\",\"password\":\"wrong\"}"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code", is("INVALID_CREDENTIALS")));

    // Valid login succeeds and returns working token
    MvcResult loginRes =
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"RICK_NUM\",\"password\":\"12345\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token", notNullValue()))
            .andExpect(jsonPath("$.userId", is(acct1.userId())))
            .andReturn();

    String loginToken =
        objectMapper.readTree(loginRes.getResponse().getContentAsString()).get("token").asText();
    assertEquals(acct1.handle(), "rick_num");
    mockMvc
        .perform(get("/friends").header("Authorization", "Bearer " + loginToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.myHandle", is("rick_num")));
  }

  @Test
  void runStartTokenPreventsInstantHighScoreForgingAndRateLimitsAbuse() throws Exception {
    // 1. Submitting a run without /runs/start runToken is rejected (422)
    mockMvc
        .perform(
            post("/runs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "id": "forged-no-token",
                      "depthMeters": 10000,
                      "durationSeconds": 3000.0,
                      "obstaclesCleared": 10000,
                      "coffinsSmashed": 100,
                      "score": 7000000,
                      "maxCombo": 10,
                      "escaped": false,
                      "checkpointsReached": 5,
                      "causeOfEnd": "dynamite"
                    }
                    """))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code", is("PLAUSIBILITY_REJECTED")));

    // 2. Get real runToken from /runs/start, then try submitting a 50-minute 7M run immediately -> rejected
    MvcResult startRes =
        mockMvc
            .perform(
                post("/runs/start")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"runId\":\"guest-run-real-1\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.runId", is("guest-run-real-1")))
            .andExpect(jsonPath("$.runToken", notNullValue()))
            .andReturn();
    String runToken =
        objectMapper.readTree(startRes.getResponse().getContentAsString()).get("runToken").asText();

    mockMvc
        .perform(
            post("/runs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    String.format(
                        """
                        {
                          "id": "guest-run-real-1",
                          "depthMeters": 10000,
                          "durationSeconds": 3000.0,
                          "obstaclesCleared": 10000,
                          "coffinsSmashed": 100,
                          "score": 7000000,
                          "maxCombo": 10,
                          "escaped": false,
                          "checkpointsReached": 5,
                          "causeOfEnd": "dynamite",
                          "runToken": "%s"
                        }
                        """,
                        runToken)))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code", is("PLAUSIBILITY_REJECTED")));

    // 3. Legitimate short run matching wall-clock elapsed time succeeds (201)
    mockMvc
        .perform(
            post("/runs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    String.format(
                        """
                        {
                          "id": "guest-run-real-1",
                          "depthMeters": 12,
                          "durationSeconds": 2.4,
                          "obstaclesCleared": 14,
                          "coffinsSmashed": 1,
                          "score": 450,
                          "maxCombo": 2,
                          "escaped": false,
                          "checkpointsReached": 0,
                          "causeOfEnd": "dynamite",
                          "runToken": "%s"
                        }
                        """,
                        runToken)))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.score", is(450)));

    // 4. Excessive auth attempts trigger 429 RATE_LIMITED
    for (int i = 0; i < 20; i++) {
      mockMvc.perform(
          post("/auth/login")
              .contentType(MediaType.APPLICATION_JSON)
              .content("{\"username\":\"nobody\",\"password\":\"123\"}"));
    }
    mockMvc
        .perform(
            post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"nobody\",\"password\":\"123\"}"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code", is("RATE_LIMITED")));
  }
}
