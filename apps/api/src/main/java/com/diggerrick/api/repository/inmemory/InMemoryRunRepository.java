package com.diggerrick.api.repository.inmemory;

import com.diggerrick.api.domain.RunHistoryPageResponse;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.repository.RunRepository;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!aws")
public class InMemoryRunRepository implements RunRepository {
  private static final Comparator<RunRecord> LEADERBOARD_ORDER =
      Comparator.comparingLong(RunRecord::score)
          .reversed()
          .thenComparing(Comparator.comparingInt(RunRecord::depthMeters).reversed())
          .thenComparing(RunRecord::durationSeconds);

  private static final Comparator<RunRecord> RECENT_ORDER =
      Comparator.comparing(
              (RunRecord r) -> r.playedAt() != null ? r.playedAt() : "",
              Comparator.reverseOrder())
          .thenComparing(
              r -> r.submittedAt() != null ? r.submittedAt() : java.time.Instant.EPOCH,
              Comparator.reverseOrder());

  private final Map<String, RunRecord> runsById = new ConcurrentHashMap<>();

  @Override
  public void save(RunRecord run) {
    runsById.put(run.runId(), run);
  }

  @Override
  public boolean createIfAbsent(RunRecord run) {
    return runsById.putIfAbsent(run.runId(), run) == null;
  }

  @Override
  public boolean claimRun(RunRecord run) {
    final boolean[] claimed = {false};
    runsById.compute(
        run.runId(),
        (id, existing) -> {
          if (existing == null || existing.userId().startsWith("guest-")) {
            claimed[0] = true;
            return run;
          }
          return existing;
        });
    return claimed[0];
  }

  @Override
  public Optional<RunRecord> findByRunId(String runId) {
    return Optional.ofNullable(runsById.get(runId));
  }

  @Override
  public List<RunRecord> findTopGlobal(int limit) {
    return runsById.values().stream()
        .sorted(LEADERBOARD_ORDER)
        .limit(limit)
        .toList();
  }

  @Override
  public List<RunRecord> findTopByDate(String dateTag, int limit) {
    return runsById.values().stream()
        .filter(r -> dateTag.equals(r.dateTag()))
        .sorted(LEADERBOARD_ORDER)
        .limit(limit)
        .toList();
  }

  @Override
  public List<RunRecord> findTopByUsers(Set<String> userIds, int limit) {
    return runsById.values().stream()
        .filter(r -> userIds.contains(r.userId()))
        .sorted(LEADERBOARD_ORDER)
        .limit(limit)
        .toList();
  }

  @Override
  public RunHistoryPageResponse findRunsByUser(String userId, int limit, String cursor) {
    if (userId == null || userId.isBlank() || limit <= 0) {
      return new RunHistoryPageResponse(List.of(), null, false);
    }
    int offset = 0;
    if (cursor != null && !cursor.isBlank()) {
      try {
        offset = Integer.parseInt(cursor.trim());
      } catch (NumberFormatException ex) {
        throw new IllegalArgumentException("Invalid pagination cursor");
      }
      if (offset < 0) {
        throw new IllegalArgumentException("Invalid pagination cursor");
      }
    }
    List<RunRecord> all =
        runsById.values().stream()
            .filter(r -> userId.equals(r.userId()))
            .sorted(RECENT_ORDER)
            .toList();
    if (offset >= all.size()) {
      return new RunHistoryPageResponse(List.of(), null, false);
    }
    int end = Math.min(all.size(), offset + limit);
    boolean hasMore = end < all.size();
    String nextCursor = hasMore ? String.valueOf(end) : null;
    return new RunHistoryPageResponse(all.subList(offset, end), nextCursor, hasMore);
  }
}
