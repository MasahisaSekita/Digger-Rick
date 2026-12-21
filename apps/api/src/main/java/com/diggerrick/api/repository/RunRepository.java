package com.diggerrick.api.repository;

import com.diggerrick.api.domain.RunHistoryPageResponse;
import com.diggerrick.api.domain.RunRecord;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface RunRepository {
  void save(RunRecord run);

  boolean createIfAbsent(RunRecord run);

  boolean claimRun(RunRecord run);

  Optional<RunRecord> findByRunId(String runId);

  List<RunRecord> findTopGlobal(int limit);

  List<RunRecord> findTopByDate(String dateTag, int limit);

  List<RunRecord> findTopByUsers(Set<String> userIds, int limit);

  RunHistoryPageResponse findRunsByUser(String userId, int limit, String cursor);
}
