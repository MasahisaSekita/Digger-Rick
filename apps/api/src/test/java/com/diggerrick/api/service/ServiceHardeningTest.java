package com.diggerrick.api.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.PlayerStatsResponse;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.domain.RunSubmissionRequest;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.repository.FriendshipRepository;
import com.diggerrick.api.repository.PlayerProfileRepository;
import com.diggerrick.api.repository.RunRepository;
import com.diggerrick.api.security.BearerTokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class ServiceHardeningTest {

  private static ApiProperties defaultProps() {
    return new ApiProperties(
        "0.1.0",
        List.of("http://localhost:5173"),
        25,
        100,
        new ApiProperties.AuthProperties(false, "0123456789abcdef0123456789abcdef", 3600L),
        new ApiProperties.AntiCheatProperties(false),
        new ApiProperties.RateLimitProperties(true, 20, 30, 60));
  }

  private static RunRecord sampleRun(String runId, String userId) {
    return new RunRecord(
        runId,
        userId,
        "Rick",
        "rick",
        120,
        30.0,
        24,
        2,
        4200,
        4,
        false,
        0,
        0.0,
        0.0,
        30.0,
        StratumId.CLAY_MAINS,
        CauseOfEnd.DYNAMITE,
        Instant.now().toString(),
        "2026-12-21",
        Instant.now(),
        false);
  }

  @Test
  void profileServiceRetriesOptimisticConflictAndFailsAfterMaxAttempts() {
    PlayerProfileRepository repo = mock(PlayerProfileRepository.class);
    ProfileService service = new ProfileService(repo);

    PlayerProfile stale = new PlayerProfile("usr_1", "rick", "Rick", "RICK-AA11");
    stale.setVersion(1L);
    PlayerProfile fresh = new PlayerProfile("usr_1", "rick", "Updated Rick", "RICK-AA11");
    fresh.setVersion(2L);

    when(repo.findByUserId("usr_1"))
        .thenReturn(Optional.of(stale))
        .thenReturn(Optional.of(fresh));
    when(repo.save(any(PlayerProfile.class)))
        .thenThrow(
            new ApiException(HttpStatus.CONFLICT, "PROFILE_CONFLICT", "conflict"))
        .thenAnswer(inv -> inv.getArgument(0, PlayerProfile.class));

    PlayerProfile result = service.recordRun("usr_1", "Rick", sampleRun("run_1", "usr_1"));
    assertEquals("Updated Rick", result.getDisplayName());
    assertEquals(1, result.getTotalRuns());
    verify(repo, times(2)).save(any(PlayerProfile.class));

    // Exhausting all 3 retries surfaces 409 PROFILE_CONFLICT (fresh deserialized instance per read, like DynamoDB)
    when(repo.findByUserId("usr_2"))
        .thenAnswer(inv -> Optional.of(new PlayerProfile("usr_2", "bob", "Bob", "RICK-BB22")));
    when(repo.save(any(PlayerProfile.class)))
        .thenThrow(new ApiException(HttpStatus.CONFLICT, "PROFILE_CONFLICT", "conflict"));

    ApiException ex =
        assertThrows(
            ApiException.class, () -> service.updateProfile("usr_2", null, "Bob New"));
    assertEquals("PROFILE_CONFLICT", ex.getCode());
    verify(repo, times(5)).save(any(PlayerProfile.class));
  }

  @Test
  void runServiceClaimGuestHandlesLostCrossContainerRaceCleanly() {
    RunRepository runRepo = mock(RunRepository.class);
    ProfileService profileService = mock(ProfileService.class);
    FriendshipRepository friendRepo = mock(FriendshipRepository.class);
    ApiProperties props = defaultProps();
    RunPlausibilityValidator validator =
        new RunPlausibilityValidator(new BearerTokenService(props, new ObjectMapper()), props);
    RunService runService =
        new RunService(
            validator,
            runRepo,
            profileService,
            friendRepo,
            props,
            new BearerTokenService(props, new ObjectMapper()));

    PlayerProfile alice = new PlayerProfile("usr_alice", "alice", "Alice", "RICK-AA11");
    when(profileService.getOrProvision("usr_alice", "Alice")).thenReturn(alice);

    RunSubmissionRequest req =
        new RunSubmissionRequest(
            "guest-race-1",
            90,
            25.0,
            18,
            1,
            2400,
            3,
            false,
            0,
            0.0,
            0.0,
            25.0,
            StratumId.CLAY_MAINS,
            CauseOfEnd.CAVE_IN,
            null,
            null,
            null,
            null);

    // Case A: Same user concurrently claimed on another container -> idempotent success, no double recordRun
    when(runRepo.findByRunId("guest-race-1"))
        .thenReturn(Optional.empty())
        .thenReturn(Optional.of(sampleRun("guest-race-1", "usr_alice")));
    when(runRepo.claimRun(any(RunRecord.class))).thenReturn(false);

    PlayerStatsResponse res = runService.claimGuestRun("usr_alice", "Alice", req);
    assertEquals("usr_alice", res.userId());
    verify(profileService, never()).recordRun(any(), any(), any());

    // Case B: Another user won the cross-container race -> 409 RUN_ALREADY_CLAIMED
    when(runRepo.findByRunId("guest-race-1"))
        .thenReturn(Optional.empty())
        .thenReturn(Optional.of(sampleRun("guest-race-1", "usr_other")));
    ApiException ex =
        assertThrows(
            ApiException.class, () -> runService.claimGuestRun("usr_alice", "Alice", req));
    assertEquals("RUN_ALREADY_CLAIMED", ex.getCode());
    assertEquals(HttpStatus.CONFLICT, ex.getStatus());
  }

  @Test
  void friendServiceAutoAcceptsWhenLosingMutualInviteRace() {
    FriendshipRepository friendRepo = mock(FriendshipRepository.class);
    PlayerProfileRepository profileRepo = mock(PlayerProfileRepository.class);
    ProfileService profileService = mock(ProfileService.class);
    FriendService friendService = new FriendService(friendRepo, profileRepo, profileService);

    PlayerProfile alice = new PlayerProfile("usr_alice", "alice", "Alice", "RICK-AA11");
    PlayerProfile bob = new PlayerProfile("usr_bob", "bob", "Bob", "RICK-BB22");
    when(profileService.getOrProvision("usr_alice", "Alice")).thenReturn(alice);
    when(profileRepo.findByFriendCode("bob")).thenReturn(Optional.empty());
    when(profileRepo.findByHandle("bob")).thenReturn(Optional.of(bob));

    FriendshipRecord bobPending =
        new FriendshipRecord(
            "fr_mutual",
            "usr_bob",
            "usr_alice",
            FriendshipRecord.Status.PENDING,
            Instant.now(),
            Instant.now());
    when(friendRepo.findBetweenUsers("usr_alice", "usr_bob"))
        .thenReturn(Optional.empty())
        .thenReturn(Optional.of(bobPending));
    when(friendRepo.createPendingIfAbsent(any(FriendshipRecord.class))).thenReturn(false);
    when(friendRepo.save(any(FriendshipRecord.class))).thenAnswer(inv -> inv.getArgument(0));

    FriendshipRecord result = friendService.sendFriendRequest("usr_alice", "Alice", "bob");
    assertEquals(FriendshipRecord.Status.ACCEPTED, result.status());
    assertEquals("fr_mutual", result.friendshipId());
  }
}
