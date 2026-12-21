package com.diggerrick.api.repository.inmemory;

import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.repository.FriendshipRepository;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!aws")
public class InMemoryFriendshipRepository implements FriendshipRepository {
  private final Map<String, FriendshipRecord> friendshipsById = new ConcurrentHashMap<>();

  @Override
  public FriendshipRecord save(FriendshipRecord record) {
    friendshipsById.put(record.friendshipId(), record);
    return record;
  }

  @Override
  public synchronized boolean createPendingIfAbsent(FriendshipRecord record) {
    if (findBetweenUsers(record.requesterUserId(), record.addresseeUserId()).isPresent()) {
      return false;
    }
    friendshipsById.put(record.friendshipId(), record);
    return true;
  }

  @Override
  public Optional<FriendshipRecord> findById(String friendshipId) {
    return Optional.ofNullable(friendshipsById.get(friendshipId));
  }

  @Override
  public Optional<FriendshipRecord> findBetweenUsers(String userA, String userB) {
    return friendshipsById.values().stream()
        .filter(f -> f.involves(userA) && f.involves(userB))
        .findFirst();
  }

  @Override
  public List<FriendshipRecord> findAllForUser(String userId) {
    return friendshipsById.values().stream().filter(f -> f.involves(userId)).toList();
  }

  @Override
  public void deleteById(String friendshipId) {
    friendshipsById.remove(friendshipId);
  }
}
