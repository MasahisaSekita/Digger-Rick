package com.diggerrick.api.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum StratumId {
  TOPSOIL("topsoil"),
  CLAY_MAINS("clay_mains"),
  CRYPTS("crypts"),
  BEDROCK("bedrock"),
  ANCIENT_RUINS("ancient_ruins"),
  HOLLOW_EARTH("hollow_earth"),
  INFERNAL_CORE("infernal_core"),
  FLESH_ABYSS("flesh_abyss"),
  ALIEN_STATION("alien_station");

  private final String wireValue;

  StratumId(String wireValue) {
    this.wireValue = wireValue;
  }

  @JsonValue
  public String wireValue() {
    return wireValue;
  }

  @JsonCreator
  public static StratumId fromWire(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    String normalized = raw.trim().toLowerCase();
    for (StratumId value : values()) {
      if (value.wireValue.equals(normalized) || value.name().equalsIgnoreCase(normalized)) {
        return value;
      }
    }
    throw new IllegalArgumentException("Unknown stratum: " + raw);
  }

  public static StratumId inferFromDepth(int depthMeters) {
    if (depthMeters < 60) return TOPSOIL;
    if (depthMeters < 160) return CLAY_MAINS;
    if (depthMeters < 300) return CRYPTS;
    if (depthMeters < 460) return BEDROCK;
    int deepOffset = depthMeters - 460;
    int cyclePos = Math.floorMod(deepOffset, 700);
    if (cyclePos < 140) return ANCIENT_RUINS;
    if (cyclePos < 280) return HOLLOW_EARTH;
    if (cyclePos < 420) return INFERNAL_CORE;
    if (cyclePos < 560) return FLESH_ABYSS;
    return ALIEN_STATION;
  }
}
