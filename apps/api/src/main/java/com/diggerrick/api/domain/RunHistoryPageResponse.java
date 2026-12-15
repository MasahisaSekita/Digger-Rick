package com.diggerrick.api.domain;

import java.util.List;

public record RunHistoryPageResponse(
    List<RunRecord> items,
    String nextCursor,
    boolean hasMore
) {}
