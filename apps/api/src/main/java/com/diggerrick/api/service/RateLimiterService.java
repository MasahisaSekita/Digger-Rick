package com.diggerrick.api.service;

import com.diggerrick.api.config.ApiProperties;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Sliding-window per-key rate limiter for authentication and run-submission endpoints. */
@Service
public class RateLimiterService {
  private static final long WINDOW_MILLIS = 60_000L;

  private final ApiProperties properties;
  private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

  public RateLimiterService(ApiProperties properties) {
    this.properties = properties;
  }

  public void checkAuth(String clientIp) {
    enforce("auth:" + normalizeKey(clientIp), properties.rateLimit().authRequestsPerMinute());
  }

  public void checkRun(String key) {
    enforce("run:" + normalizeKey(key), properties.rateLimit().runRequestsPerMinute());
  }

  public void checkProfile(String userId) {
    enforce("profile:" + normalizeKey(userId), properties.rateLimit().authRequestsPerMinute());
  }

  public void checkSocial(String userId) {
    enforce("social:" + normalizeKey(userId), properties.rateLimit().runRequestsPerMinute());
  }

  public void checkRead(String key) {
    enforce("read:" + normalizeKey(key), properties.rateLimit().readRequestsPerMinute());
  }

  private void enforce(String bucketKey, int maxPerMinute) {
    if (!properties.rateLimit().enabled()) return;

    long now = System.currentTimeMillis();
    long cutoff = now - WINDOW_MILLIS;

    Deque<Long> timestamps = buckets.computeIfAbsent(bucketKey, k -> new ArrayDeque<>());
    synchronized (timestamps) {
      while (!timestamps.isEmpty() && timestamps.peekFirst() < cutoff) {
        timestamps.pollFirst();
      }
      if (timestamps.size() >= maxPerMinute) {
        long oldest = timestamps.peekFirst() != null ? timestamps.peekFirst() : now;
        int retryAfterSeconds = (int) Math.max(1L, (oldest + WINDOW_MILLIS - now + 999L) / 1000L);
        throw new ApiException(
            HttpStatus.TOO_MANY_REQUESTS,
            "RATE_LIMITED",
            "Too many requests; please slow down and try again shortly",
            retryAfterSeconds);
      }
      timestamps.addLast(now);
    }

    if (buckets.size() > 10_000) {
      buckets.entrySet().removeIf(entry -> {
        synchronized (entry.getValue()) {
          return entry.getValue().isEmpty() || entry.getValue().peekLast() < cutoff;
        }
      });
    }
  }

  private static String normalizeKey(String raw) {
    return raw == null || raw.isBlank() ? "unknown" : raw.trim();
  }
}
