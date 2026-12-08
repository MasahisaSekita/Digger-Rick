package com.diggerrick.api.service;

import com.diggerrick.api.domain.AuthRequests.AuthResponse;
import com.diggerrick.api.domain.AuthRequests.LoginRequest;
import com.diggerrick.api.domain.AuthRequests.SignupRequest;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.UserAccount;
import com.diggerrick.api.repository.PlayerProfileRepository;
import com.diggerrick.api.repository.UserAccountRepository;
import com.diggerrick.api.security.BearerTokenService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/** Handles salted password signup/login and issues signed bearer tokens. */
@Service
public class AuthService {
  private final UserAccountRepository userAccountRepository;
  private final PlayerProfileRepository profileRepository;
  private final ProfileService profileService;
  private final PasswordEncoder passwordEncoder;
  private final BearerTokenService tokenService;
  private final String dummyHash;

  public AuthService(
      UserAccountRepository userAccountRepository,
      PlayerProfileRepository profileRepository,
      ProfileService profileService,
      PasswordEncoder passwordEncoder,
      BearerTokenService tokenService) {
    this.userAccountRepository = userAccountRepository;
    this.profileRepository = profileRepository;
    this.profileService = profileService;
    this.passwordEncoder = passwordEncoder;
    this.tokenService = tokenService;
    this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
  }

  public AuthResponse signup(SignupRequest req) {
    String rawUsername = req.username().trim();
    String usernameLower = rawUsername.toLowerCase(Locale.ROOT);

    if (req.password() == null || req.password().isBlank()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_PASSWORD", "Password must not be empty");
    }

    byte[] pwBytes = req.password().getBytes(StandardCharsets.UTF_8);
    byte[] confirmBytes =
        req.confirmPassword() != null
            ? req.confirmPassword().getBytes(StandardCharsets.UTF_8)
            : new byte[0];
    if (!MessageDigest.isEqual(pwBytes, confirmBytes)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "PASSWORD_MISMATCH", "Passwords do not match");
    }

    if (userAccountRepository.findByUsername(usernameLower).isPresent()
        || profileRepository.findByHandle(rawUsername).isPresent()) {
      throw new ApiException(
          HttpStatus.CONFLICT, "USERNAME_TAKEN", "Username is already taken");
    }

    String displayName =
        req.displayName() != null && !req.displayName().isBlank()
            ? req.displayName().trim()
            : rawUsername;

    String userId = "usr_" + UUID.randomUUID();
    String passwordHash = passwordEncoder.encode(req.password());

    UserAccount account =
        new UserAccount(
            userId, usernameLower, rawUsername, displayName, passwordHash, Instant.now());
    if (!userAccountRepository.createIfAbsent(account)) {
      throw new ApiException(
          HttpStatus.CONFLICT, "USERNAME_TAKEN", "Username is already taken");
    }

    PlayerProfile profile = profileService.createForSignup(userId, rawUsername, displayName);
    String token = tokenService.issueToken(userId, profile.getDisplayName());
    return new AuthResponse(token, userId, profile.getHandle(), profile.getDisplayName());
  }

  public AuthResponse login(LoginRequest req) {
    String usernameLower = req.username().trim().toLowerCase(Locale.ROOT);
    UserAccount account = userAccountRepository.findByUsername(usernameLower).orElse(null);

    if (account == null) {
      // Constant-time mitigation against username enumeration timing side channels
      passwordEncoder.matches(req.password(), dummyHash);
      throw new ApiException(
          HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid username or password");
    }

    if (!passwordEncoder.matches(req.password(), account.passwordHash())) {
      throw new ApiException(
          HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid username or password");
    }

    PlayerProfile profile =
        profileService.getOrProvision(account.userId(), account.displayName());
    String token = tokenService.issueToken(account.userId(), profile.getDisplayName());
    return new AuthResponse(
        token, account.userId(), profile.getHandle(), profile.getDisplayName());
  }
}
