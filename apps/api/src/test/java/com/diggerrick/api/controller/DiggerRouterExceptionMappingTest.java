package com.diggerrick.api.controller;

import static org.hamcrest.Matchers.is;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.service.AuthService;
import com.diggerrick.api.service.FriendService;
import com.diggerrick.api.service.ProfileService;
import com.diggerrick.api.service.RateLimiterService;
import com.diggerrick.api.service.RunService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import software.amazon.awssdk.core.exception.ApiCallTimeoutException;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.dynamodb.model.ProvisionedThroughputExceededException;

class DiggerRouterExceptionMappingTest {

  @Test
  void routerFilterMapsAwsSdkFailuresToClean503And504Json() throws Exception {
    RunService runService = mock(RunService.class);
    AuthService authService = mock(AuthService.class);
    ProfileService profileService = mock(ProfileService.class);
    FriendService friendService = mock(FriendService.class);
    ApiProperties props =
        new ApiProperties(
            "0.1.0",
            List.of("http://localhost:5173"),
            25,
            100,
            new ApiProperties.AuthProperties(false, "0123456789abcdef0123456789abcdef", 3600L),
            new ApiProperties.AntiCheatProperties(false),
            new ApiProperties.RateLimitProperties(true, 20, 30, 60));
    RateLimiterService limiter = new RateLimiterService(props);
    Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    var router =
        new DiggerRouterConfig()
            .diggerRoutes(
                authService,
                runService,
                profileService,
                friendService,
                limiter,
                validator,
                new ObjectMapper());
    MockMvc mvc = MockMvcBuilders.routerFunctions(router).build();

    when(runService.getLeaderboard("global", null, null, null))
        .thenThrow(ProvisionedThroughputExceededException.builder().message("throttled").build())
        .thenThrow(ApiCallTimeoutException.create(8000))
        .thenThrow(SdkException.builder().message("ddb down").build());

    mvc.perform(get("/leaderboard?scope=global"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(header().string("Retry-After", "2"))
        .andExpect(jsonPath("$.code", is("DATABASE_THROTTLED")));

    mvc.perform(get("/leaderboard?scope=global"))
        .andExpect(status().isGatewayTimeout())
        .andExpect(jsonPath("$.code", is("UPSTREAM_TIMEOUT")));

    mvc.perform(get("/leaderboard?scope=global"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code", is("DATABASE_UNAVAILABLE")));
  }
}
