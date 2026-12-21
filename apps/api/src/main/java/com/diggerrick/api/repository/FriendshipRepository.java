package com.diggerrick.api.repository;

import com.diggerrick.api.domain.FriendshipRecord;
import java.util.List;
import java.util.Optional;

public interface FriendshipRepository {
  FriendshipRecord save(FriendshipRecord record);

  boolean createPendingIfAbsent(FriendshipRecord record);

  Optional<FriendshipRecord> findById(String friendshipId);

  Optional<FriendshipRecord> findBetweenUsers(String userA, String userB);

  List<FriendshipRecord> findAllForUser(String userId);

  void deleteById(String friendshipId);
}
