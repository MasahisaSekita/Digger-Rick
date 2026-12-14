package com.diggerrick.api.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum CauseOfEnd {
  SPOTLIGHT("spotlight"),
  TOMMY_GUN("tommy_gun"),
  CAVE_IN("cave_in"),
  STEAM_PIPE("steam_pipe"),
  DYNAMITE("dynamite"),
  TAR_FIRE("tar_fire"),
  FALLING_RUBBLE("falling_rubble"),
  DIGWORM("digworm"),
  LIZARD_SHOT("lizard_shot"),
  SPIDER_SHOCK("spider_shock"),
  BILE_SPIDER("bile_spider"),
  ESCAPED("escaped");

  private final String wireValue;

  CauseOfEnd(String wireValue) {
    this.wireValue = wireValue;
  }

  @JsonValue
  public String wireValue() {
    return wireValue;
  }

  @JsonCreator
  public static CauseOfEnd fromWire(String raw) {
    if (raw == null) {
      throw new IllegalArgumentException("causeOfEnd is required");
    }
    String normalized = raw.trim().toLowerCase();
    for (CauseOfEnd value : values()) {
      if (value.wireValue.equals(normalized) || value.name().equalsIgnoreCase(normalized)) {
        return value;
      }
    }
    throw new IllegalArgumentException("Unknown causeOfEnd: " + raw);
  }
}
