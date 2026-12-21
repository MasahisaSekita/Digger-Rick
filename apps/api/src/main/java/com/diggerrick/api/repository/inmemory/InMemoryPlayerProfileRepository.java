package com.diggerrick.api.repository.inmemory;

import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.repository.PlayerProfileRepository;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!aws")
public class InMemoryPlayerProfileRepository implements PlayerProfileRepository {
  private final Map<String, PlayerProfile> profilesByUserId = new ConcurrentHashMap<>();

  @Override
  public Optional<PlayerProfile> findByUserId(String userId) {
    return Optional.ofNullable(profilesByUserId.get(userId));
  }

  @Override
  public Optional<PlayerProfile> findByHandle(String handle) {
    if (handle == null) return Optional.empty();
    String target = handle.trim().toLowerCase(Locale.ROOT);
    return profilesByUserId.values().stream()
        .filter(p -> p.getHandle() != null && p.getHandle().toLowerCase(Locale.ROOT).equals(target))
        .findFirst();
  }

  @Override
  public Optional<PlayerProfile> findByFriendCode(String friendCode) {
    if (friendCode == null) return Optional.empty();
    String target = friendCode.trim().toUpperCase(Locale.ROOT);
    return profilesByUserId.values().stream()
        .filter(
            p ->
                p.getFriendCode() != null
                    && p.getFriendCode().toUpperCase(Locale.ROOT).equals(target))
        .findFirst();
  }

  @Override
  public PlayerProfile save(PlayerProfile profile) {
    profile.setVersion(profile.getVersion() + 1);
    profilesByUserId.put(profile.getUserId(), profile);
    return profile;
  }
}
