package com.diggerrick.api.repository.inmemory;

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

  private final Map<String, RunRecord> runsById = new ConcurrentHashMap<>();

  @Override
  public void save(RunRecord run) {
    runsById.put(run.runId(), run);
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
}
