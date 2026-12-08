package com.diggerrick.api.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.diggerrick.api.config.ApiProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class BearerTokenServiceTest {

  private static ApiProperties propsWithSecret(String secret) {
    return new ApiProperties(
        "0.1.0",
        List.of("http://localhost:5173"),
        25,
        100,
        new ApiProperties.AuthProperties(false, secret, 3600L),
        new ApiProperties.AntiCheatProperties(true),
        new ApiProperties.RateLimitProperties(true, 20, 30));
  }

  @Test
  void awsProfileRejectsBlankOrShortAuthSecret() {
    MockEnvironment awsEnv = new MockEnvironment().withProperty("spring.profiles.active", "aws");
    awsEnv.setActiveProfiles("aws");

    assertThrows(
        IllegalStateException.class,
        () -> new BearerTokenService(propsWithSecret(""), new ObjectMapper(), awsEnv));
    assertThrows(
        IllegalStateException.class,
        () ->
            new BearerTokenService(
                propsWithSecret("too-short-secret"), new ObjectMapper(), awsEnv));
  }

  @Test
  void awsProfileAcceptsConfiguredSecretAndLocalProfileAllowsFallback() {
    MockEnvironment awsEnv = new MockEnvironment();
    awsEnv.setActiveProfiles("aws");
    BearerTokenService awsService =
        new BearerTokenService(
            propsWithSecret("0123456789abcdef0123456789abcdef"), new ObjectMapper(), awsEnv);
    String awsToken = awsService.issueToken("usr_1", "Digger Rick");
    assertEquals("usr_1", awsService.verifyToken(awsToken).orElseThrow().userId());

    MockEnvironment localEnv = new MockEnvironment();
    localEnv.setActiveProfiles("local");
    BearerTokenService localService =
        new BearerTokenService(propsWithSecret(""), new ObjectMapper(), localEnv);
    String localToken = localService.issueToken("usr_2", "Local Rick");
    assertTrue(localService.verifyToken(localToken).isPresent());
  }
}
