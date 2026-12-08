package com.diggerrick.api.repository;

import com.diggerrick.api.domain.UserAccount;
import java.util.Optional;

public interface UserAccountRepository {
  Optional<UserAccount> findByUsername(String username);

  Optional<UserAccount> findByUserId(String userId);

  UserAccount save(UserAccount account);

  /** Atomically inserts a new account if its normalized username key does not already exist. */
  boolean createIfAbsent(UserAccount account);
}
