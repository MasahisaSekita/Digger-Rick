package com.diggerrick.api.domain;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class AuthRequests {
  private AuthRequests() {}

  public record SignupRequest(
      @NotBlank(message = "username is required")
      @Pattern(
          regexp = "^[a-zA-Z0-9_-]{2,24}$",
          message = "username must be 2-24 chars using letters, numbers, _ or -"
      )
      String username,
      @Size(max = 32, message = "displayName must be at most 32 chars")
      String displayName,
      @NotBlank(message = "password must not be empty")
      @Size(min = 1, max = 256, message = "password must be 1-256 chars")
      String password,
      @NotBlank(message = "confirmPassword is required")
      @Size(min = 1, max = 256, message = "confirmPassword must be 1-256 chars")
      String confirmPassword
  ) {}

  public record LoginRequest(
      @NotBlank(message = "username is required")
      @Size(max = 32)
      String username,
      @NotBlank(message = "password must not be empty")
      @Size(min = 1, max = 256)
      String password
  ) {}

  public record AuthResponse(
      String token,
      String userId,
      String handle,
      String displayName
  ) {}
}
