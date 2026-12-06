package com.diggerrick.api.service;

import java.util.List;

public class PlausibilityViolationException extends RuntimeException {
  private final List<String> reasons;

  public PlausibilityViolationException(List<String> reasons) {
    super("Run failed plausibility validation: " + String.join("; ", reasons));
    this.reasons = List.copyOf(reasons);
  }

  public List<String> getReasons() {
    return reasons;
  }
}
