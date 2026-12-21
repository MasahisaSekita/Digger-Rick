package com.diggerrick.api.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "digger")
public record ApiProperties(
    String version,
    List<String> corsAllowedOrigins,
    int defaultLeaderboardLimit,
    int maxLeaderboardLimit,
    AuthProperties auth,
    AntiCheatProperties antiCheat,
    RateLimitProperties rateLimit
) {
  public ApiProperties {
    if (version == null || version.isBlank()) version = "0.1.0";
    if (corsAllowedOrigins == null || corsAllowedOrigins.isEmpty()) {
      corsAllowedOrigins = List.of("http://localhost:5173");
    }
    if (defaultLeaderboardLimit <= 0) defaultLeaderboardLimit = 25;
    if (maxLeaderboardLimit <= 0) maxLeaderboardLimit = 100;
    if (auth == null) {
      auth = new AuthProperties(false, "", 604800L);
    }
    if (antiCheat == null) {
      antiCheat = new AntiCheatProperties(true);
    }
    if (rateLimit == null) {
      rateLimit = new RateLimitProperties(true, 20, 30, 60);
    }
  }

  public record AuthProperties(boolean allowDevHeaders, String tokenSecret, long tokenTtlSeconds) {
    public AuthProperties {
      if (tokenTtlSeconds <= 0) tokenTtlSeconds = 604800L;
    }
  }

  public record AntiCheatProperties(boolean requireRunToken) {}

  public record RateLimitProperties(
      boolean enabled,
      int authRequestsPerMinute,
      int runRequestsPerMinute,
      int readRequestsPerMinute) {
    public RateLimitProperties(
        boolean enabled, int authRequestsPerMinute, int runRequestsPerMinute) {
      this(enabled, authRequestsPerMinute, runRequestsPerMinute, 60);
    }

    public RateLimitProperties {
      if (authRequestsPerMinute <= 0) authRequestsPerMinute = 20;
      if (runRequestsPerMinute <= 0) runRequestsPerMinute = 30;
      if (readRequestsPerMinute <= 0) readRequestsPerMinute = 60;
    }
  }
}
