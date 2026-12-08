package com.diggerrick.api.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.diggerrick.api.config.ApiProperties;
import com.diggerrick.api.domain.AuthRequests.SignupRequest;
import com.diggerrick.api.repository.PlayerProfileRepository;
import com.diggerrick.api.repository.UserAccountRepository;
import com.diggerrick.api.security.BearerTokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;

class AuthServiceTest {

  @Test
  void signupMapsConcurrentCreateRaceToConflictWithoutCreatingProfile() {
    UserAccountRepository accountRepo = mock(UserAccountRepository.class);
    PlayerProfileRepository profileRepo = mock(PlayerProfileRepository.class);
    ProfileService profileService = mock(ProfileService.class);
    BearerTokenService tokenService =
        new BearerTokenService(
            new ApiProperties(
                "0.1.0",
                List.of("http://localhost:5173"),
                25,
                100,
                new ApiProperties.AuthProperties(false, "0123456789abcdef0123456789abcdef", 3600L),
                new ApiProperties.AntiCheatProperties(true),
                new ApiProperties.RateLimitProperties(true, 20, 30)),
            new ObjectMapper());

    when(accountRepo.findByUsername("rick")).thenReturn(Optional.empty());
    when(profileRepo.findByHandle("rick")).thenReturn(Optional.empty());
    when(accountRepo.createIfAbsent(any())).thenReturn(false);

    AuthService authService =
        new AuthService(
            accountRepo,
            profileRepo,
            profileService,
            Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8(),
            tokenService);

    ApiException ex =
        assertThrows(
            ApiException.class,
            () -> authService.signup(new SignupRequest("rick", "Rick", "1234", "1234")));
    assertEquals(HttpStatus.CONFLICT, ex.getStatus());
    assertEquals("USERNAME_TAKEN", ex.getCode());
    verify(profileService, never()).createForSignup(any(), any(), any());
  }
}
