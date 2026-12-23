package com.diggerrick.api.service;

import io.sentry.Sentry;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Thin wrapper around Sentry's Spring Boot auto-configured client for explicitly reporting
 * unexpected API/storage exceptions with route context. Safe no-op when `SENTRY_DSN` is unset.
 */
@Service
public class ErrorTrackingService {

  public boolean isEnabled() {
    return Sentry.isEnabled();
  }

  public void captureException(Throwable ex, Map<String, String> tags) {
    if (!Sentry.isEnabled() || ex == null) return;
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
