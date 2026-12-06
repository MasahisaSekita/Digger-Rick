package com.diggerrick.api.controller;

import com.diggerrick.api.config.ApiProperties;
import java.time.Instant;
import java.util.Map;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
  private final ApiProperties properties;
  private final Environment environment;

  public HealthController(ApiProperties properties, Environment environment) {
    this.properties = properties;
    this.environment = environment;
  }

  @GetMapping("/health")
  public Map<String, Object> health() {
    String[] profiles = environment.getActiveProfiles();
    String profile = profiles.length > 0 ? String.join(",", profiles) : "local";
    return Map.of(
        "status", "ok",
        "service", "digger-rick-api",
        "version", properties.version(),
        "profile", profile,
        "timestamp", Instant.now().toString());
  }
}
