package com.diggerrick.api.domain;

import java.time.Instant;

public record UserAccount(
    String userId,
    String usernameLower,
    String handle,
    String displayName,
    String passwordHash,
    Instant createdAt
) {}
