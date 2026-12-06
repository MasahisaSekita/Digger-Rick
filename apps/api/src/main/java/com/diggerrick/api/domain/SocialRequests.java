package com.diggerrick.api.domain;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class SocialRequests {
  private SocialRequests() {}

  public record SendFriendRequest(
      @NotBlank(message = "target (handle, friendCode, or userId) is required")
      @Size(max = 64)
      String target
  ) {}

  public record UpdateProfileRequest(
      @Pattern(
          regexp = "^[a-zA-Z0-9_-]{3,24}$",
          message = "handle must be 3-24 chars using letters, numbers, _ or -"
      )
      String handle,
      @Size(min = 1, max = 32, message = "displayName must be 1-32 chars")
      String displayName
  ) {}
}
