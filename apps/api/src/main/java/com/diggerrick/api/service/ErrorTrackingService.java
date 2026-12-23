package com.diggerrick.api.service;

import com.diggerrick.api.config.ApiProperties;
import io.sentry.Sentry;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

/**
 * Lightweight Sentry error reporter that activates only when `SENTRY_DSN` (`digger.sentry.dsn`) is
 * configured. Safe no-op in local dev and tests.
 */
@Service
public class ErrorTrackingService {
  private static final Logger log = LoggerFactory.getLogger(ErrorTrackingService.class);

  private final boolean enabled;

  public ErrorTrackingService() {
    this.enabled = false;
  }

  @Autowired
  public ErrorTrackingService(
      @Value("${digger.sentry.dsn:}") String dsn,
      ApiProperties properties,
      Environment environment) {
    String trimmed = dsn != null ? dsn.trim() : "";
    if (trimmed.isEmpty()) {
      this.enabled = false;
      return;
    }

    boolean isAws = environment != null && environment.acceptsProfiles(Profiles.of("aws"));
    String version = properties != null ? properties.version() : "0.1.0";

    Sentry.init(
        options -> {
          options.setDsn(trimmed);
          options.setEnvironment(isAws ? "aws" : "local");
          options.setRelease("digger-rick-api@" + version);
          options.setSendDefaultPii(false);
          options.setTracesSampleRate(0.0);
        });
    this.enabled = Sentry.isEnabled();
    log.info("Sentry error tracking enabled (env={})", isAws ? "aws" : "local");
  }

  public boolean isEnabled() {
    return enabled;
  }

  public void captureException(Throwable ex, Map<String, String> tags) {
    if (!enabled || ex == null) return;
    Sentry.withScope(
        scope -> {
          if (tags != null) {
            tags.forEach(
                (k, v) -> {
                  if (k != null && v != null && !v.isBlank()) {
                    scope.setTag(k, v);
                  }
                });
          }
          Sentry.captureException(ex);
        });
  }
}
