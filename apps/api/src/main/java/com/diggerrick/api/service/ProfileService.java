package com.diggerrick.api.service;

import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.repository.PlayerProfileRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ProfileService {
  private final PlayerProfileRepository profileRepository;
  private final ConcurrentHashMap<String, Object> userLocks = new ConcurrentHashMap<>();

  public ProfileService(PlayerProfileRepository profileRepository) {
    this.profileRepository = profileRepository;
  }

  private Object lockFor(String userId) {
    if (userLocks.size() > 10_000) {
      userLocks.clear();
    }
    return userLocks.computeIfAbsent(userId, k -> new Object());
  }

  public PlayerProfile getOrProvision(String userId, String preferredDisplayName) {
    synchronized (lockFor(userId)) {
      return profileRepository
          .findByUserId(userId)
          .orElseGet(() -> createDefaultProfile(userId, preferredDisplayName));
    }
  }

  public PlayerProfile createForSignup(String userId, String handle, String displayName) {
    String friendCode = generateFriendCode(userId);
    int suffix = 1;
    while (profileRepository.findByFriendCode(friendCode).isPresent()) {
      friendCode = generateFriendCode(userId + "#" + suffix++);
    }
    return profileRepository.save(new PlayerProfile(userId, handle, displayName, friendCode));
  }

  public PlayerProfile requireExisting(String userId) {
    return profileRepository
        .findByUserId(userId)
        .orElseThrow(
            () ->
                new ApiException(
                    HttpStatus.NOT_FOUND, "PROFILE_NOT_FOUND", "Player profile not found"));
  }

  private static final int MAX_OPTIMISTIC_RETRIES = 3;

  public PlayerProfile updateProfile(
      String userId, String requestedHandle, String requestedDisplayName) {
    boolean hasHandle = requestedHandle != null && !requestedHandle.isBlank();
    boolean hasDisplayName = requestedDisplayName != null && !requestedDisplayName.isBlank();
    if (!hasHandle && !hasDisplayName) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "VALIDATION_ERROR",
          "At least one of handle or displayName is required");
    }

    for (int attempt = 0; attempt < MAX_OPTIMISTIC_RETRIES; attempt++) {
      try {
        synchronized (lockFor(userId)) {
          PlayerProfile profile = getOrProvision(userId, requestedDisplayName);
          boolean changed = false;

          if (hasHandle) {
            String trimmed = requestedHandle.trim();
            if (!trimmed.equals(profile.getHandle())) {
              profileRepository
                  .findByHandle(trimmed)
                  .ifPresent(
                      existing -> {
                        if (!existing.getUserId().equals(userId)) {
                          throw new ApiException(
                              HttpStatus.CONFLICT, "HANDLE_TAKEN", "Handle is already claimed");
                        }
                      });
              profile.setHandle(trimmed);
              changed = true;
            }
          }

          if (hasDisplayName) {
            String trimmedName = requestedDisplayName.trim();
            if (!trimmedName.equals(profile.getDisplayName())) {
              profile.setDisplayName(trimmedName);
              changed = true;
            }
          }

          return changed ? profileRepository.save(profile) : profile;
        }
      } catch (ApiException ex) {
        if (!"PROFILE_CONFLICT".equals(ex.getCode()) || attempt == MAX_OPTIMISTIC_RETRIES - 1) {
          throw ex;
        }
      }
    }
    throw new ApiException(
        HttpStatus.CONFLICT, "PROFILE_CONFLICT", "Profile was updated concurrently; please retry");
  }

  public PlayerProfile recordRun(String userId, String preferredDisplayName, RunRecord run) {
    for (int attempt = 0; attempt < MAX_OPTIMISTIC_RETRIES; attempt++) {
      try {
        synchronized (lockFor(userId)) {
          PlayerProfile profile = getOrProvision(userId, preferredDisplayName);
          profile.recordRun(run);
          return profileRepository.save(profile);
        }
      } catch (ApiException ex) {
        if (!"PROFILE_CONFLICT".equals(ex.getCode()) || attempt == MAX_OPTIMISTIC_RETRIES - 1) {
          throw ex;
        }
      }
    }
    throw new ApiException(
        HttpStatus.CONFLICT, "PROFILE_CONFLICT", "Profile was updated concurrently; please retry");
  }

  public PlayerProfile save(PlayerProfile profile) {
    synchronized (lockFor(profile.getUserId())) {
      return profileRepository.save(profile);
    }
  }

  private PlayerProfile createDefaultProfile(String userId, String preferredDisplayName) {
    String baseHandle = sanitizeHandleBase(userId);
    String handle = baseHandle;
    int suffix = 1;
    while (profileRepository.findByHandle(handle).isPresent()) {
      handle = baseHandle + "_" + suffix++;
    }

    String displayName =
        preferredDisplayName != null && !preferredDisplayName.isBlank()
            ? preferredDisplayName.trim()
            : handle;

    String friendCode = generateFriendCode(userId);
    while (profileRepository.findByFriendCode(friendCode).isPresent()) {
      friendCode = generateFriendCode(userId + "#" + suffix++);
    }

    return profileRepository.save(new PlayerProfile(userId, handle, displayName, friendCode));
  }

  private static String sanitizeHandleBase(String rawUserId) {
    String cleaned = rawUserId.replaceAll("[^a-zA-Z0-9_-]", "_");
    if (cleaned.length() < 3) {
      cleaned = "digger_" + cleaned;
    }
    if (cleaned.length() > 20) {
      cleaned = cleaned.substring(0, 20);
    }
    return cleaned.toLowerCase(Locale.ROOT);
  }

  private static String generateFriendCode(String seed) {
    try {
      byte[] digest = MessageDigest.getInstance("SHA-256").digest(seed.getBytes(StandardCharsets.UTF_8));
      String hex = HexFormat.of().formatHex(digest).substring(0, 4).toUpperCase(Locale.ROOT);
      return "RICK-" + hex;
    } catch (Exception ex) {
      return "RICK-" + Integer.toHexString(seed.hashCode()).toUpperCase(Locale.ROOT);
    }
  }
}
