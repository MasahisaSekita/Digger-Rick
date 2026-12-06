package com.diggerrick.api.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "digger")
public record ApiProperties(
    String version,
    List<String> corsAllowedOrigins,
    int defaultLeaderboardLimit,
    int maxLeaderboardLimit
) {
  public ApiProperties {
    if (version == null || version.isBlank()) version = "0.1.0";
    if (corsAllowedOrigins == null || corsAllowedOrigins.isEmpty()) {
      corsAllowedOrigins = List.of("http://localhost:5173");
    }
    if (defaultLeaderboardLimit <= 0) defaultLeaderboardLimit = 25;
    if (maxLeaderboardLimit <= 0) maxLeaderboardLimit = 100;
  }
}
