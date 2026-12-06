package com.diggerrick.api.repository;

import com.diggerrick.api.domain.PlayerProfile;
import java.util.Optional;

public interface PlayerProfileRepository {
  Optional<PlayerProfile> findByUserId(String userId);

  Optional<PlayerProfile> findByHandle(String handle);

  Optional<PlayerProfile> findByFriendCode(String friendCode);

  PlayerProfile save(PlayerProfile profile);
}
