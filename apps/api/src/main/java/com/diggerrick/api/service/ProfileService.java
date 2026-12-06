package com.diggerrick.api.service;

import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.repository.PlayerProfileRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ProfileService {
  private final PlayerProfileRepository profileRepository;

  public ProfileService(PlayerProfileRepository profileRepository) {
    this.profileRepository = profileRepository;
  }

  public PlayerProfile getOrProvision(String userId, String preferredDisplayName) {
    return profileRepository
        .findByUserId(userId)
        .orElseGet(() -> createDefaultProfile(userId, preferredDisplayName));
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

  public PlayerProfile updateProfile(String userId, String requestedHandle, String requestedDisplayName) {
    PlayerProfile profile = getOrProvision(userId, requestedDisplayName);

    if (requestedHandle != null && !requestedHandle.isBlank()) {
      String trimmed = requestedHandle.trim();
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
    }

    if (requestedDisplayName != null && !requestedDisplayName.isBlank()) {
      profile.setDisplayName(requestedDisplayName.trim());
    }

    return profileRepository.save(profile);
  }

  public PlayerProfile save(PlayerProfile profile) {
    return profileRepository.save(profile);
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
