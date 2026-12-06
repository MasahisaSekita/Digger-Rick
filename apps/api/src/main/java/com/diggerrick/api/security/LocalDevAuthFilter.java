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

/** Resolves dev player identities from headers during local (non-AWS) runs. */
public class LocalDevAuthFilter extends OncePerRequestFilter {

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    if (SecurityContextHolder.getContext().getAuthentication() == null) {
      CurrentPlayer parsed = parsePlayerFromHeaders(req);
      if (parsed != null) {
        var token =
            new UsernamePasswordAuthenticationToken(
                parsed, null, List.of(new SimpleGrantedAuthority("ROLE_PLAYER")));
        SecurityContextHolder.getContext().setAuthentication(token);
      }
    }
    chain.doFilter(req, res);
  }

  private CurrentPlayer parsePlayerFromHeaders(HttpServletRequest req) {
    String devUser = req.getHeader("X-Dev-User");
    if (devUser != null && !devUser.isBlank()) {
      String devName = req.getHeader("X-Dev-Name");
      String display = devName != null && !devName.isBlank() ? devName.trim() : devUser.trim();
      return new CurrentPlayer(devUser.trim(), display);
    }

    String bearer = req.getHeader("Authorization");
    if (bearer != null && bearer.startsWith("Bearer dev:")) {
      String rest = bearer.substring(11).trim();
      if (!rest.isEmpty()) {
        int colon = rest.indexOf(':');
        String id = colon >= 0 ? rest.substring(0, colon).trim() : rest;
        String display = colon >= 0 ? rest.substring(colon + 1).trim() : id;
        if (!id.isEmpty()) {
          return new CurrentPlayer(id, display.isEmpty() ? id : display);
        }
      }
    }
    return null;
  }
}
