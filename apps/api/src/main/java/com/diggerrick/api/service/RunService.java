package com.diggerrick.api.service;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.LeaderboardEntry;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.PlayerStatsResponse;
import com.diggerrick.api.domain.RunHistoryPageResponse;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.domain.RunStartRequests.RunStartResponse;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.repository.FriendshipRepository;
import com.diggerrick.api.repository.RunRepository;
import com.diggerrick.api.security.BearerTokenService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class RunService {
  private final RunPlausibilityValidator validator;
  private final RunRepository runRepository;
  private final ProfileService profileService;
  private final FriendshipRepository friendshipRepository;
  private final ApiProperties apiProperties;
  private final BearerTokenService tokenService;
  private final ConcurrentHashMap<String, Object> runLocks = new ConcurrentHashMap<>();

  public RunService(
      RunPlausibilityValidator validator,
      RunRepository runRepository,
      ProfileService profileService,
      FriendshipRepository friendshipRepository,
      ApiProperties apiProperties,
      BearerTokenService tokenService) {
    this.validator = validator;
    this.runRepository = runRepository;
    this.profileService = profileService;
    this.friendshipRepository = friendshipRepository;
    this.apiProperties = apiProperties;
    this.tokenService = tokenService;
  }

  private Object lockForRun(String runId) {
    if (runLocks.size() > 10_000) {
      runLocks.clear();
    }
    return runLocks.computeIfAbsent(runId, k -> new Object());
  }

  public RunStartResponse startRun(String authenticatedUserId, String requestedRunId) {
    String runId =
        requestedRunId != null && !requestedRunId.isBlank()
            ? requestedRunId.trim()
            : "run_" + UUID.randomUUID();
    if (runRepository.findByRunId(runId).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_RUN", "Run ID already submitted");
    }
    Instant issuedAt = Instant.now();
    String runToken = tokenService.issueRunToken(runId, authenticatedUserId, issuedAt);
    return new RunStartResponse(runId, runToken, issuedAt.toString());
  }

  public RunRecord submitRun(
      String authenticatedUserId,
      String preferredDisplayName,
      RunSubmissionRequest req) {
    validator.validateOrThrow(req, authenticatedUserId, Instant.now());

    String runId = req.id().trim();
    synchronized (lockForRun(runId)) {
      if (runRepository.findByRunId(runId).isPresent()) {
        throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_RUN", "Run ID already submitted");
      }

      boolean isAuthenticated = authenticatedUserId != null && !authenticatedUserId.isBlank();
      String ownerId = isAuthenticated ? authenticatedUserId : "guest-" + runId;

      String handle;
      String displayName;
      if (isAuthenticated) {
        PlayerProfile profile = profileService.getOrProvision(ownerId, preferredDisplayName);
        handle = profile.getHandle();
        displayName = profile.getDisplayName();
      } else {
        handle = "guest";
        displayName = "Anonymous Digger";
      }

      RunRecord record = toRunRecord(runId, ownerId, handle, displayName, req, false);
      if (!runRepository.createIfAbsent(record)) {
        throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_RUN", "Run ID already submitted");
      }

      if (isAuthenticated) {
        profileService.recordRun(ownerId, preferredDisplayName, record);
      }
      return record;
    }
  }

  public PlayerStatsResponse claimGuestRun(
      String userId, String preferredDisplayName, RunSubmissionRequest req) {
    validator.validateOrThrow(req, userId, Instant.now());

    String runId = req.id().trim();
    synchronized (lockForRun(runId)) {
      Optional<RunRecord> existing = runRepository.findByRunId(runId);
      if (existing.isPresent()) {
        RunRecord found = existing.get();
        if (found.userId().equals(userId)) {
          return PlayerStatsResponse.fromProfile(
              profileService.getOrProvision(userId, preferredDisplayName));
        }
        if (!found.userId().startsWith("guest-")) {
          throw new ApiException(
              HttpStatus.CONFLICT,
              "RUN_ALREADY_CLAIMED",
              "That run has already been claimed by another account");
        }
      }

      PlayerProfile profile = profileService.getOrProvision(userId, preferredDisplayName);
      RunRecord claimed =
          toRunRecord(runId, userId, profile.getHandle(), profile.getDisplayName(), req, true);
      if (!runRepository.claimRun(claimed)) {
        Optional<RunRecord> rechecked = runRepository.findByRunId(runId);
        if (rechecked.isPresent() && rechecked.get().userId().equals(userId)) {
          return PlayerStatsResponse.fromProfile(
              profileService.getOrProvision(userId, preferredDisplayName));
        }
        throw new ApiException(
            HttpStatus.CONFLICT,
            "RUN_ALREADY_CLAIMED",
            "That run has already been claimed by another account");
      }
      PlayerProfile updated = profileService.recordRun(userId, preferredDisplayName, claimed);
      return PlayerStatsResponse.fromProfile(updated);
    }
  }

  private static final int DEFAULT_RUN_HISTORY_PAGE_SIZE = 20;
  private static final int MAX_RUN_HISTORY_PAGE_SIZE = 50;

  public PlayerStatsResponse getMyStats(String userId, String preferredDisplayName) {
    PlayerProfile profile = profileService.getOrProvision(userId, preferredDisplayName);
    return PlayerStatsResponse.fromProfile(profile);
  }

  public RunHistoryPageResponse getMyRuns(
      String userId, Integer requestedLimit, String cursor) {
    int limit =
        requestedLimit == null
            ? DEFAULT_RUN_HISTORY_PAGE_SIZE
            : Math.max(1, Math.min(MAX_RUN_HISTORY_PAGE_SIZE, requestedLimit));
    return runRepository.findRunsByUser(userId, limit, cursor);
  }

  public List<LeaderboardEntry> getLeaderboard(
      String scope, String dateTag, Integer requestedLimit, String requesterUserId) {
    String normalizedScope = scope == null ? "global" : scope.trim().toLowerCase(Locale.ROOT);
    int limit =
        requestedLimit == null
            ? apiProperties.defaultLeaderboardLimit()
            : Math.max(1, Math.min(apiProperties.maxLeaderboardLimit(), requestedLimit));

    List<RunRecord> rows;
    if ("daily".equals(normalizedScope)) {
      String tag =
          dateTag != null && !dateTag.isBlank()
              ? dateTag.trim()
              : LocalDate.now(ZoneOffset.UTC).toString();
      rows = runRepository.findTopByDate(tag, limit);
    } else if ("friends".equals(normalizedScope)) {
      if (requesterUserId == null || requesterUserId.isBlank()) {
        throw new ApiException(
            HttpStatus.UNAUTHORIZED,
            "AUTH_REQUIRED",
            "Sign in required to view friends leaderboard");
      }
      Set<String> memberIds = new HashSet<>();
      memberIds.add(requesterUserId);
      for (FriendshipRecord f : friendshipRepository.findAllForUser(requesterUserId)) {
        if (f.status() == FriendshipRecord.Status.ACCEPTED) {
          memberIds.add(f.peerOf(requesterUserId));
        }
      }
      rows = runRepository.findTopByUsers(memberIds, limit);
    } else if ("global".equals(normalizedScope)) {
      rows = runRepository.findTopGlobal(limit);
    } else {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "INVALID_SCOPE",
          "scope must be 'global', 'daily', or 'friends'");
    }

    List<LeaderboardEntry> result = new ArrayList<>(rows.size());
    for (int i = 0; i < rows.size(); i++) {
      RunRecord r = rows.get(i);
      result.add(
          new LeaderboardEntry(
              i + 1,
              r.runId(),
              r.userId(),
              r.handle(),
              r.displayName(),
              r.depthMeters(),
              r.score(),
              r.durationSeconds(),
              r.escaped(),
              r.causeOfEnd(),
              r.endStratum(),
              r.longestEnlightenedSeconds(),
              r.dateTag(),
              r.playedAt()));
    }
    return result;
  }

  private RunRecord toRunRecord(
      String runId,
      String userId,
      String handle,
      String displayName,
      RunSubmissionRequest req,
      boolean claimedFromGuest) {
    Instant now = Instant.now();
    String playedAt =
        req.playedAt() != null && !req.playedAt().isBlank() ? req.playedAt().trim() : now.toString();
    String dateTag =
        req.dateTag() != null && !req.dateTag().isBlank()
            ? req.dateTag().trim()
            : playedAt.length() >= 10
                ? playedAt.substring(0, 10)
                : LocalDate.now(ZoneOffset.UTC).toString();
    StratumId stratum =
        req.endStratum() != null ? req.endStratum() : StratumId.inferFromDepth(req.depthMeters());

    return new RunRecord(
        runId,
        userId,
        displayName,
        handle,
        req.depthMeters(),
        req.durationSeconds(),
        req.obstaclesCleared(),
        req.coffinsSmashed(),
        req.score(),
        req.maxCombo(),
        req.escaped(),
        req.checkpointsReached(),
        req.longestEnlightenedSeconds() != null ? req.longestEnlightenedSeconds() : 0.0,
        req.longestGoldRushSeconds() != null ? req.longestGoldRushSeconds() : 0.0,
        req.soberSeconds() != null ? req.soberSeconds() : req.durationSeconds(),
        stratum,
        req.causeOfEnd(),
        playedAt,
        dateTag,
        now,
        claimedFromGuest);
  }
}
