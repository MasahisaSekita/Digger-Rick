package com.diggerrick.api.security;

import java.util.Optional;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.Jwt;

public record CurrentPlayer(String userId, String displayName) {

  public static Optional<CurrentPlayer> extract(Authentication auth) {
    if (auth == null || !auth.isAuthenticated()) {
      return Optional.empty();
    }
    if (auth.getPrincipal() instanceof CurrentPlayer current) {
      return Optional.of(current);
    }
    if (auth.getPrincipal() instanceof Jwt jwtToken) {
      String subject = jwtToken.getSubject();
      if (subject == null || subject.isBlank()) {
        return Optional.empty();
      }
      String preferred = jwtToken.getClaimAsString("preferred_username");
      String cognito = jwtToken.getClaimAsString("cognito:username");
      String nameClaim = jwtToken.getClaimAsString("name");
      String resolvedName =
          preferred != null && !preferred.isBlank()
              ? preferred.trim()
              : cognito != null && !cognito.isBlank()
                  ? cognito.trim()
                  : nameClaim != null && !nameClaim.isBlank() ? nameClaim.trim() : subject;
      return Optional.of(new CurrentPlayer(subject, resolvedName));
    }
    String principalName = auth.getName();
    if (principalName == null || principalName.isBlank() || "anonymousUser".equals(principalName)) {
      return Optional.empty();
    }
    return Optional.of(new CurrentPlayer(principalName, principalName));
  }

  public static CurrentPlayer require(Authentication auth) {
    return extract(auth)
        .orElseThrow(() -> new IllegalStateException("Expected authenticated player"));
  }
}
