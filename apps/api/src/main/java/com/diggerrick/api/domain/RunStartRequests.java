package com.diggerrick.api.domain;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class RunStartRequests {
  private RunStartRequests() {}

  public record RunStartRequest(
      @Size(max = 80)
      @Pattern(
          regexp = "^$|^[a-zA-Z0-9_-]{8,80}$",
          message = "runId must be 8-80 chars using letters, numbers, _ or -"
      )
      String runId
  ) {}

  public record RunStartResponse(String runId, String runToken, String issuedAt) {}
}
