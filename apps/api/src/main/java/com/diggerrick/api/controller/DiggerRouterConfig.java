package com.diggerrick.api.controller;

import com.diggerrick.api.domain.AuthRequests.LoginRequest;
import com.diggerrick.api.domain.AuthRequests.SignupRequest;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.PlayerStatsResponse;
import com.diggerrick.api.domain.RunStartRequests.RunStartRequest;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.domain.SocialRequests.SendFriendRequest;
import com.diggerrick.api.domain.SocialRequests.UpdateProfileRequest;
import com.diggerrick.api.security.CurrentPlayer;
import com.diggerrick.api.service.ApiException;
import com.diggerrick.api.service.AuthService;
import com.diggerrick.api.service.ErrorTrackingService;
import com.diggerrick.api.service.FriendService;
import com.diggerrick.api.service.PlausibilityViolationException;
import com.diggerrick.api.service.ProfileService;
import com.diggerrick.api.service.RateLimiterService;
import com.diggerrick.api.service.RunService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerRequest;
import org.springframework.web.servlet.function.ServerResponse;
import software.amazon.awssdk.core.exception.ApiCallAttemptTimeoutException;
import software.amazon.awssdk.core.exception.ApiCallTimeoutException;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.dynamodb.model.ProvisionedThroughputExceededException;

@Configuration
public class DiggerRouterConfig {
  private static final int MAX_REQUEST_BODY_BYTES = 65_536;

  RouterFunction<ServerResponse> diggerRoutes(
      AuthService authService,
      RunService runService,
      ProfileService profileService,
      FriendService friendService,
      RateLimiterService rateLimiterService,
      Validator validator,
      ObjectMapper objectMapper) {
    return diggerRoutes(
        authService,
        runService,
        profileService,
        friendService,
        rateLimiterService,
        validator,
        objectMapper,
        new ErrorTrackingService());
  }

  @Bean
  RouterFunction<ServerResponse> diggerRoutes(
      AuthService authService,
      RunService runService,
      ProfileService profileService,
      FriendService friendService,
      RateLimiterService rateLimiterService,
      Validator validator,
      ObjectMapper objectMapper,
      ErrorTrackingService errorTracking) {
    return RouterFunctions.route()
        .POST(
            "/auth/signup",
            req -> {
              rateLimiterService.checkAuth(clientIp(req));
              SignupRequest body = readAndValidate(req, SignupRequest.class, validator, objectMapper);
              return ServerResponse.status(HttpStatus.CREATED).body(authService.signup(body));
            })
        .POST(
            "/auth/login",
            req -> {
              rateLimiterService.checkAuth(clientIp(req));
              LoginRequest body = readAndValidate(req, LoginRequest.class, validator, objectMapper);
              return ServerResponse.ok().body(authService.login(body));
            })
        .POST(
            "/runs/start",
            req -> {
              CurrentPlayer player = extractPlayer(req);
              rateLimiterService.checkRun(runRateKey(req, player));
              RunStartRequest body =
                  readOptionalBody(req, RunStartRequest.class, validator, objectMapper);
              return ServerResponse.status(HttpStatus.CREATED)
                  .body(
                      runService.startRun(
                          player != null ? player.userId() : null,
                          body != null ? body.runId() : null));
            })
        .POST(
            "/runs",
            req -> {
              CurrentPlayer player = extractPlayer(req);
              rateLimiterService.checkRun(runRateKey(req, player));
              return handleSubmitRun(req, runService, validator, objectMapper);
            })
        .GET("/leaderboard", req -> handleLeaderboard(req, runService, rateLimiterService))
        .GET("/me/stats", req -> handleMyStats(req, runService, rateLimiterService))
        .GET("/me/runs", req -> handleMyRuns(req, runService, rateLimiterService))
        .PUT(
            "/me/profile",
            req ->
                handleUpdateProfile(req, profileService, rateLimiterService, validator, objectMapper))
        .POST(
            "/me/claim-guest",
            req -> {
              CurrentPlayer me = requirePlayer(req);
              rateLimiterService.checkRun(runRateKey(req, me));
              return handleClaimGuest(req, runService, validator, objectMapper);
            })
        .GET("/friends", req -> handleFriendsOverview(req, friendService, rateLimiterService))
        .POST(
            "/friends/requests",
            req ->
                handleSendFriendRequest(
                    req, friendService, rateLimiterService, validator, objectMapper))
        .POST(
            "/friends/requests/{requestId}/accept",
            req -> {
              CurrentPlayer me = requirePlayer(req);
              rateLimiterService.checkSocial(me.userId());
              var updated = friendService.acceptRequest(me.userId(), req.pathVariable("requestId"));
              return ServerResponse.ok().body(updated);
            })
        .POST(
            "/friends/requests/{requestId}/decline",
            req -> {
              CurrentPlayer me = requirePlayer(req);
              rateLimiterService.checkSocial(me.userId());
              friendService.declineOrCancelRequest(me.userId(), req.pathVariable("requestId"));
              return ServerResponse.noContent().build();
            })
        .DELETE(
            "/friends/{friendUserId}",
            req -> {
              CurrentPlayer me = requirePlayer(req);
              rateLimiterService.checkSocial(me.userId());
              friendService.removeFriend(me.userId(), req.pathVariable("friendUserId"));
              return ServerResponse.noContent().build();
            })
        .GET(
            "/friends/{friendUserId}/stats",
            req -> {
              CurrentPlayer me = requirePlayer(req);
              rateLimiterService.checkRead(runRateKey(req, me));
              PlayerStatsResponse stats =
                  friendService.getFriendStats(me.userId(), req.pathVariable("friendUserId"));
              return ServerResponse.ok().body(stats);
            })
        .filter(
            (req, next) -> {
              try {
                return next.handle(req);
              } catch (PlausibilityViolationException ex) {
                return ServerResponse.unprocessableEntity()
                    .body(
                        Map.of(
                            "code", "PLAUSIBILITY_REJECTED",
                            "error", ex.getMessage(),
                            "reasons", ex.getReasons()));
              } catch (ApiException ex) {
                var builder = ServerResponse.status(ex.getStatus());
                if (ex.getRetryAfterSeconds() != null) {
                  builder.header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()));
                }
                return builder.body(Map.of("code", ex.getCode(), "error", ex.getMessage()));
              } catch (ProvisionedThroughputExceededException ex) {
                errorTracking.captureException(
                    ex,
                    Map.of(
                        "handler", "router",
                        "code", "DATABASE_THROTTLED",
                        "path", req.path()));
                return ServerResponse.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .header("Retry-After", "2")
                    .body(
                        Map.of(
                            "code", "DATABASE_THROTTLED",
                            "error", "Service is busy; please retry shortly"));
              } catch (ApiCallTimeoutException | ApiCallAttemptTimeoutException ex) {
                errorTracking.captureException(
                    ex,
                    Map.of(
                        "handler", "router",
                        "code", "UPSTREAM_TIMEOUT",
                        "path", req.path()));
                return ServerResponse.status(HttpStatus.GATEWAY_TIMEOUT)
                    .body(
                        Map.of(
                            "code", "UPSTREAM_TIMEOUT",
                            "error", "Database request timed out; please retry"));
              } catch (SdkException ex) {
                errorTracking.captureException(
                    ex,
                    Map.of(
                        "handler", "router",
                        "code", "DATABASE_UNAVAILABLE",
                        "path", req.path()));
                return ServerResponse.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(
                        Map.of(
                            "code", "DATABASE_UNAVAILABLE",
                            "error", "Temporary storage error; please retry shortly"));
              } catch (HttpMessageNotReadableException | IllegalArgumentException ex) {
                return ServerResponse.badRequest()
                    .body(Map.of("code", "INVALID_PAYLOAD", "error", ex.getMessage()));
              }
            })
        .build();
  }

  private ServerResponse handleSubmitRun(
      ServerRequest req, RunService runService, Validator validator, ObjectMapper objectMapper)
      throws Exception {
    RunSubmissionRequest body =
        readAndValidate(req, RunSubmissionRequest.class, validator, objectMapper);
    CurrentPlayer player = extractPlayer(req);
    var saved =
        runService.submitRun(
            player != null ? player.userId() : null,
            player != null ? player.displayName() : null,
            body);
    return ServerResponse.status(HttpStatus.CREATED).body(saved);
  }

  private ServerResponse handleLeaderboard(
      ServerRequest req, RunService runService, RateLimiterService rateLimiterService) {
    CurrentPlayer viewer = extractPlayer(req);
    rateLimiterService.checkRead(runRateKey(req, viewer));
    String scope = req.param("scope").orElse("global");
    String dateTag = req.param("dateTag").orElse(null);
    Integer limit = req.param("limit").map(Integer::valueOf).orElse(null);
    var rows =
        runService.getLeaderboard(scope, dateTag, limit, viewer != null ? viewer.userId() : null);
    return ServerResponse.ok().body(rows);
  }

  private ServerResponse handleMyStats(
      ServerRequest req, RunService runService, RateLimiterService rateLimiterService) {
    CurrentPlayer me = requirePlayer(req);
    rateLimiterService.checkRead(runRateKey(req, me));
    return ServerResponse.ok().body(runService.getMyStats(me.userId(), me.displayName()));
  }

  private ServerResponse handleMyRuns(
      ServerRequest req, RunService runService, RateLimiterService rateLimiterService) {
    CurrentPlayer me = requirePlayer(req);
    rateLimiterService.checkRun(runRateKey(req, me));
    Integer limit = req.param("limit").map(Integer::valueOf).orElse(null);
    String cursor = req.param("cursor").orElse(null);
    return ServerResponse.ok().body(runService.getMyRuns(me.userId(), limit, cursor));
  }

  private ServerResponse handleUpdateProfile(
      ServerRequest req,
      ProfileService profileService,
      RateLimiterService rateLimiterService,
      Validator validator,
      ObjectMapper objectMapper)
      throws Exception {
    CurrentPlayer me = requirePlayer(req);
    rateLimiterService.checkProfile(me.userId());
    UpdateProfileRequest body =
        readAndValidate(req, UpdateProfileRequest.class, validator, objectMapper);
    PlayerProfile updated =
        profileService.updateProfile(me.userId(), body.handle(), body.displayName());
    return ServerResponse.ok().body(PlayerStatsResponse.fromProfile(updated));
  }

  private ServerResponse handleClaimGuest(
      ServerRequest req, RunService runService, Validator validator, ObjectMapper objectMapper)
      throws Exception {
    CurrentPlayer me = requirePlayer(req);
    RunSubmissionRequest body =
        readAndValidate(req, RunSubmissionRequest.class, validator, objectMapper);
    return ServerResponse.ok()
        .body(runService.claimGuestRun(me.userId(), me.displayName(), body));
  }

  private ServerResponse handleFriendsOverview(
      ServerRequest req, FriendService friendService, RateLimiterService rateLimiterService) {
    CurrentPlayer me = requirePlayer(req);
    rateLimiterService.checkRead(runRateKey(req, me));
    return ServerResponse.ok().body(friendService.getOverview(me.userId(), me.displayName()));
  }

  private ServerResponse handleSendFriendRequest(
      ServerRequest req,
      FriendService friendService,
      RateLimiterService rateLimiterService,
      Validator validator,
      ObjectMapper objectMapper)
      throws Exception {
    CurrentPlayer me = requirePlayer(req);
    rateLimiterService.checkSocial(me.userId());
    SendFriendRequest body =
        readAndValidate(req, SendFriendRequest.class, validator, objectMapper);
    var record = friendService.sendFriendRequest(me.userId(), me.displayName(), body.target());
    return ServerResponse.status(HttpStatus.CREATED).body(record);
  }

  private static CurrentPlayer extractPlayer(ServerRequest req) {
    Authentication auth = req.servletRequest().getUserPrincipal() instanceof Authentication a ? a : null;
    return CurrentPlayer.extract(auth).orElse(null);
  }

  private static CurrentPlayer requirePlayer(ServerRequest req) {
    CurrentPlayer player = extractPlayer(req);
    if (player == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Authentication required");
    }
    return player;
  }

  private static <T> T readOptionalBody(
      ServerRequest req, Class<T> type, Validator validator, ObjectMapper objectMapper)
      throws Exception {
    byte[] bytes = readBoundedBodyBytes(req);
    if (bytes.length == 0) {
      return null;
    }
    return parseAndValidateBytes(req, bytes, type, validator, objectMapper);
  }

  private static String clientIp(ServerRequest req) {
    String addr = req.servletRequest().getRemoteAddr();
    return addr != null ? addr : "unknown";
  }

  private static String runRateKey(ServerRequest req, CurrentPlayer player) {
    return player != null ? "u:" + player.userId() : "ip:" + clientIp(req);
  }

  private static <T> T readAndValidate(
      ServerRequest req, Class<T> type, Validator validator, ObjectMapper objectMapper)
      throws Exception {
    byte[] bytes = readBoundedBodyBytes(req);
    if (bytes.length == 0) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_PAYLOAD", "JSON request body is required");
    }
    return parseAndValidateBytes(req, bytes, type, validator, objectMapper);
  }

  private static byte[] readBoundedBodyBytes(ServerRequest req) throws Exception {
    long contentLength = req.servletRequest().getContentLengthLong();
    if (contentLength > MAX_REQUEST_BODY_BYTES) {
      throw new ApiException(
          HttpStatus.PAYLOAD_TOO_LARGE,
          "PAYLOAD_TOO_LARGE",
          "Request body exceeds " + MAX_REQUEST_BODY_BYTES + " byte limit");
    }
    InputStream in = req.servletRequest().getInputStream();
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buffer = new byte[4096];
    int total = 0;
    int read;
    while ((read = in.read(buffer)) != -1) {
      total += read;
      if (total > MAX_REQUEST_BODY_BYTES) {
        throw new ApiException(
            HttpStatus.PAYLOAD_TOO_LARGE,
            "PAYLOAD_TOO_LARGE",
            "Request body exceeds " + MAX_REQUEST_BODY_BYTES + " byte limit");
      }
      out.write(buffer, 0, read);
    }
    return out.toByteArray();
  }

  private static <T> T parseAndValidateBytes(
      ServerRequest req,
      byte[] bytes,
      Class<T> type,
      Validator validator,
      ObjectMapper objectMapper) {
    String contentType = req.servletRequest().getContentType();
    if (contentType != null && !contentType.toLowerCase(Locale.ROOT).contains("json")) {
      throw new ApiException(
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          "UNSUPPORTED_MEDIA_TYPE",
          "Content-Type must be application/json");
    }
    final T body;
    try {
      body = objectMapper.readValue(bytes, type);
    } catch (JsonProcessingException ex) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_PAYLOAD", "Malformed JSON request body");
    } catch (Exception ex) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_PAYLOAD", "Could not read JSON request body");
    }
    Set<ConstraintViolation<T>> violations = validator.validate(body);
    if (!violations.isEmpty()) {
      List<String> details =
          violations.stream().map(v -> v.getPropertyPath() + ": " + v.getMessage()).toList();
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", String.join("; ", details));
    }
    return body;
  }
}
