package com.diggerrick.api.repository.inmemory;

import com.diggerrick.api.domain.UserAccount;
import com.diggerrick.api.repository.UserAccountRepository;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!aws")
public class InMemoryUserAccountRepository implements UserAccountRepository {
  private final Map<String, UserAccount> accountsByUsername = new ConcurrentHashMap<>();
  private final Map<String, UserAccount> accountsByUserId = new ConcurrentHashMap<>();

  @Override
  public Optional<UserAccount> findByUsername(String username) {
    if (username == null) return Optional.empty();
    return Optional.ofNullable(accountsByUsername.get(username.trim().toLowerCase(Locale.ROOT)));
  }

  @Override
  public Optional<UserAccount> findByUserId(String userId) {
    if (userId == null) return Optional.empty();
    return Optional.ofNullable(accountsByUserId.get(userId));
  }

  @Override
  public UserAccount save(UserAccount account) {
    accountsByUsername.put(account.usernameLower(), account);
    accountsByUserId.put(account.userId(), account);
    return account;
  }

  @Override
  public boolean createIfAbsent(UserAccount account) {
    UserAccount existing = accountsByUsername.putIfAbsent(account.usernameLower(), account);
    if (existing != null) {
      return false;
    }
    accountsByUserId.put(account.userId(), account);
    return true;
  }
}
