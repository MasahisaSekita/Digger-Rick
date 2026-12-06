package com.diggerrick.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** Authenticates requests presenting a valid HMAC-SHA256 signed Bearer token. */
public class TokenAuthFilter extends OncePerRequestFilter {
  private final BearerTokenService tokenService;

  public TokenAuthFilter(BearerTokenService tokenService) {
    this.tokenService = tokenService;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    if (SecurityContextHolder.getContext().getAuthentication() == null) {
      String header = req.getHeader("Authorization");
      if (header != null && header.startsWith("Bearer ")) {
        String token = header.substring(7).trim();
        tokenService
            .verifyToken(token)
            .ifPresent(
                player -> {
                  var auth =
                      new UsernamePasswordAuthenticationToken(
                          player, null, List.of(new SimpleGrantedAuthority("ROLE_PLAYER")));
                  SecurityContextHolder.getContext().setAuthentication(auth);
                });
      }
    }
    chain.doFilter(req, res);
  }
}
