package com.diggerrick.api.domain;

import java.time.Instant;
import java.util.List;

public record FriendsOverviewResponse(
    String myUserId,
    String myHandle,
    String myDisplayName,
    String myFriendCode,
    List<FriendSummary> friends,
    List<FriendRequestView> incomingRequests,
    List<FriendRequestView> outgoingRequests
) {
  public record FriendSummary(
      String userId,
      String handle,
      String displayName,
      String friendCode,
      int bestDepth,
      long bestScore,
      double bestEnlightenedSeconds,
      int totalRuns,
      int totalEscapes,
      Instant friendsSince
  ) {}

  public record FriendRequestView(
      String requestId,
      String peerUserId,
      String peerHandle,
      String peerDisplayName,
      String peerFriendCode,
      Instant createdAt
  ) {}
}
