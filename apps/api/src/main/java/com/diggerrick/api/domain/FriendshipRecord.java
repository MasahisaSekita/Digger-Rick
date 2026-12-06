package com.diggerrick.api.domain;

import java.time.Instant;

public record FriendshipRecord(
    String friendshipId,
    String requesterUserId,
    String addresseeUserId,
    Status status,
    Instant createdAt,
    Instant updatedAt
) {
  public enum Status {
    PENDING,
    ACCEPTED
  }

  public boolean involves(String userId) {
    return requesterUserId.equals(userId) || addresseeUserId.equals(userId);
  }

  public String peerOf(String userId) {
    return requesterUserId.equals(userId) ? addresseeUserId : requesterUserId;
  }
}
