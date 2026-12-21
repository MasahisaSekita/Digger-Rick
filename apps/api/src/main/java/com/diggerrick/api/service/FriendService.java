package com.diggerrick.api.service;

import com.diggerrick.api.domain.FriendsOverviewResponse;
import com.diggerrick.api.domain.FriendsOverviewResponse.FriendRequestView;
import com.diggerrick.api.domain.FriendsOverviewResponse.FriendSummary;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.PlayerStatsResponse;
import com.diggerrick.api.repository.FriendshipRepository;
import com.diggerrick.api.repository.PlayerProfileRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class FriendService {
  private final FriendshipRepository friendshipRepository;
  private final PlayerProfileRepository profileRepository;
  private final ProfileService profileService;
  private final ConcurrentHashMap<String, Object> pairLocks = new ConcurrentHashMap<>();

  public FriendService(
      FriendshipRepository friendshipRepository,
      PlayerProfileRepository profileRepository,
      ProfileService profileService) {
    this.friendshipRepository = friendshipRepository;
    this.profileRepository = profileRepository;
    this.profileService = profileService;
  }

  private Object lockForPair(String userA, String userB) {
    if (pairLocks.size() > 10_000) {
      pairLocks.clear();
    }
    String key = userA.compareTo(userB) <= 0 ? userA + "#" + userB : userB + "#" + userA;
    return pairLocks.computeIfAbsent(key, k -> new Object());
  }

  public FriendsOverviewResponse getOverview(String userId, String preferredDisplayName) {
    PlayerProfile me = profileService.getOrProvision(userId, preferredDisplayName);
    List<FriendshipRecord> records = friendshipRepository.findAllForUser(userId);

    List<FriendSummary> friends = new ArrayList<>();
    List<FriendRequestView> incoming = new ArrayList<>();
    List<FriendRequestView> outgoing = new ArrayList<>();

    for (FriendshipRecord record : records) {
      String peerId = record.peerOf(userId);
      PlayerProfile peer = profileRepository.findByUserId(peerId).orElse(null);
      if (peer == null) continue;

      if (record.status() == FriendshipRecord.Status.ACCEPTED) {
        friends.add(
            new FriendSummary(
                peer.getUserId(),
                peer.getHandle(),
                peer.getDisplayName(),
                peer.getFriendCode(),
                peer.getBestDepth(),
                peer.getBestScore(),
                peer.getBestEnlightenedSeconds(),
                peer.getTotalRuns(),
                peer.getTotalEscapes(),
                record.updatedAt()));
      } else if (record.addresseeUserId().equals(userId)) {
        incoming.add(
            new FriendRequestView(
                record.friendshipId(),
                peer.getUserId(),
                peer.getHandle(),
                peer.getDisplayName(),
                peer.getFriendCode(),
                record.createdAt()));
      } else {
        outgoing.add(
            new FriendRequestView(
                record.friendshipId(),
                peer.getUserId(),
                peer.getHandle(),
                peer.getDisplayName(),
                peer.getFriendCode(),
                record.createdAt()));
      }
    }

    friends.sort(
        Comparator.comparingInt(FriendSummary::bestDepth)
            .reversed()
            .thenComparing(Comparator.comparingLong(FriendSummary::bestScore).reversed()));

    return new FriendsOverviewResponse(
        me.getUserId(),
        me.getHandle(),
        me.getDisplayName(),
        me.getFriendCode(),
        friends,
        incoming,
        outgoing);
  }

  public FriendshipRecord sendFriendRequest(
      String requesterUserId, String preferredDisplayName, String rawTarget) {
    PlayerProfile me = profileService.getOrProvision(requesterUserId, preferredDisplayName);
    PlayerProfile target = resolveTargetProfile(rawTarget);

    if (target.getUserId().equals(me.getUserId())) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "SELF_FRIEND", "You cannot send a friend request to yourself");
    }

    synchronized (lockForPair(me.getUserId(), target.getUserId())) {
      Optional<FriendshipRecord> existing =
          friendshipRepository.findBetweenUsers(me.getUserId(), target.getUserId());
      if (existing.isPresent()) {
        FriendshipRecord record = existing.get();
        if (record.status() == FriendshipRecord.Status.ACCEPTED) {
          throw new ApiException(
              HttpStatus.CONFLICT, "ALREADY_FRIENDS", "You are already friends with this player");
        }
        if (record.requesterUserId().equals(me.getUserId())) {
          throw new ApiException(
              HttpStatus.CONFLICT, "REQUEST_ALREADY_SENT", "Friend request already pending");
        }
        // Mutual add: peer already invited us, so auto-accept!
        FriendshipRecord accepted =
            new FriendshipRecord(
                record.friendshipId(),
                record.requesterUserId(),
                record.addresseeUserId(),
                FriendshipRecord.Status.ACCEPTED,
                record.createdAt(),
                Instant.now());
        return friendshipRepository.save(accepted);
      }

      Instant now = Instant.now();
      FriendshipRecord created =
          new FriendshipRecord(
              UUID.randomUUID().toString(),
              me.getUserId(),
              target.getUserId(),
              FriendshipRecord.Status.PENDING,
              now,
              now);
      if (friendshipRepository.createPendingIfAbsent(created)) {
        return created;
      }

      // Lost a cross-instance race against a concurrent invite for the same pair
      Optional<FriendshipRecord> raced =
          friendshipRepository.findBetweenUsers(me.getUserId(), target.getUserId());
      if (raced.isPresent()) {
        FriendshipRecord record = raced.get();
        if (record.status() == FriendshipRecord.Status.ACCEPTED) {
          throw new ApiException(
              HttpStatus.CONFLICT, "ALREADY_FRIENDS", "You are already friends with this player");
        }
        if (record.requesterUserId().equals(me.getUserId())) {
          throw new ApiException(
              HttpStatus.CONFLICT, "REQUEST_ALREADY_SENT", "Friend request already pending");
        }
        FriendshipRecord accepted =
            new FriendshipRecord(
                record.friendshipId(),
                record.requesterUserId(),
                record.addresseeUserId(),
                FriendshipRecord.Status.ACCEPTED,
                record.createdAt(),
                Instant.now());
        return friendshipRepository.save(accepted);
      }
      throw new ApiException(
          HttpStatus.CONFLICT, "REQUEST_ALREADY_SENT", "Friend request already pending");
    }
  }

  public FriendshipRecord acceptRequest(String userId, String requestId) {
    FriendshipRecord initial =
        friendshipRepository
            .findById(requestId)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "REQUEST_NOT_FOUND", "Friend request not found"));

    synchronized (lockForPair(initial.requesterUserId(), initial.addresseeUserId())) {
      FriendshipRecord record =
          friendshipRepository
              .findById(requestId)
              .orElseThrow(
                  () ->
                      new ApiException(
                          HttpStatus.NOT_FOUND, "REQUEST_NOT_FOUND", "Friend request not found"));

      if (!record.addresseeUserId().equals(userId)) {
        throw new ApiException(
            HttpStatus.FORBIDDEN,
            "FORBIDDEN_REQUEST_ACTION",
            "Only the recipient can accept this friend request");
      }
      if (record.status() == FriendshipRecord.Status.ACCEPTED) {
        return record;
      }

      FriendshipRecord accepted =
          new FriendshipRecord(
              record.friendshipId(),
              record.requesterUserId(),
              record.addresseeUserId(),
              FriendshipRecord.Status.ACCEPTED,
              record.createdAt(),
              Instant.now());
      return friendshipRepository.save(accepted);
    }
  }

  public void declineOrCancelRequest(String userId, String requestId) {
    FriendshipRecord initial =
        friendshipRepository
            .findById(requestId)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "REQUEST_NOT_FOUND", "Friend request not found"));

    synchronized (lockForPair(initial.requesterUserId(), initial.addresseeUserId())) {
      FriendshipRecord record =
          friendshipRepository
              .findById(requestId)
              .orElseThrow(
                  () ->
                      new ApiException(
                          HttpStatus.NOT_FOUND, "REQUEST_NOT_FOUND", "Friend request not found"));

      if (!record.involves(userId)) {
        throw new ApiException(
            HttpStatus.FORBIDDEN, "FORBIDDEN_REQUEST_ACTION", "Not part of this friend request");
      }
      friendshipRepository.deleteById(requestId);
    }
  }

  public void removeFriend(String userId, String friendUserId) {
    synchronized (lockForPair(userId, friendUserId)) {
      FriendshipRecord record =
          friendshipRepository
              .findBetweenUsers(userId, friendUserId)
              .filter(r -> r.status() == FriendshipRecord.Status.ACCEPTED)
              .orElseThrow(
                  () ->
                      new ApiException(
                          HttpStatus.NOT_FOUND, "FRIENDSHIP_NOT_FOUND", "Friendship not found"));
      friendshipRepository.deleteById(record.friendshipId());
    }
  }

  public PlayerStatsResponse getFriendStats(String requesterUserId, String friendUserId) {
    if (requesterUserId.equals(friendUserId)) {
      return PlayerStatsResponse.fromProfile(profileService.requireExisting(friendUserId));
    }

    FriendshipRecord record =
        friendshipRepository
            .findBetweenUsers(requesterUserId, friendUserId)
            .filter(r -> r.status() == FriendshipRecord.Status.ACCEPTED)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.FORBIDDEN,
                        "NOT_FRIENDS",
                        "You must be accepted friends to view detailed friend stats"));

    PlayerProfile friend = profileService.requireExisting(record.peerOf(requesterUserId));
    return PlayerStatsResponse.fromProfile(friend);
  }

  private PlayerProfile resolveTargetProfile(String rawTarget) {
    String trimmed = rawTarget == null ? "" : rawTarget.trim();
    String target = trimmed.startsWith("@") ? trimmed.substring(1).trim() : trimmed;
    if (target.isEmpty()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_TARGET", "Target handle or friend code is required");
    }

    return profileRepository
        .findByFriendCode(target)
        .or(() -> profileRepository.findByHandle(target))
        .or(() -> profileRepository.findByUserId(target))
        .orElseThrow(
            () ->
                new ApiException(
                    HttpStatus.NOT_FOUND,
                    "PLAYER_NOT_FOUND",
                    "No player found matching '" + rawTarget + "'"));
  }
}
