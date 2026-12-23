package com.diggerrick.api.config;

import com.diggerrick.api.security.BearerTokenService;
import com.diggerrick.api.security.LocalDevAuthFilter;
import com.diggerrick.api.security.TokenAuthFilter;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

  @Bean
  PasswordEncoder passwordEncoder() {
    // Salted PBKDF2-HMAC-SHA256 (16-byte random salt, 310k iterations)
    return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8();
  }

  @Bean
  @Profile("!aws")
  SecurityFilterChain localSecurityChain(
      HttpSecurity http, BearerTokenService tokenService, ApiProperties properties)
      throws Exception {
    configureSharedRules(http);
    http.addFilterBefore(
        new TokenAuthFilter(tokenService), UsernamePasswordAuthenticationFilter.class);
    if (properties.auth().allowDevHeaders()) {
      http.addFilterBefore(new LocalDevAuthFilter(), UsernamePasswordAuthenticationFilter.class);
    }
    return http.build();
  }

  @Bean
  @Profile("aws")
  SecurityFilterChain awsSecurityChain(
      HttpSecurity http,
      BearerTokenService tokenService,
      @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String cognitoIssuerUri)
      throws Exception {
    configureSharedRules(http);
    http.addFilterBefore(
        new TokenAuthFilter(tokenService), UsernamePasswordAuthenticationFilter.class);
    if (cognitoIssuerUri != null && !cognitoIssuerUri.isBlank()) {
      http.oauth2ResourceServer(oauth -> oauth.jwt(Customizer.withDefaults()));
    }
    return http.build();
  }

  private void configureSharedRules(HttpSecurity http) throws Exception {
    http.csrf(csrf -> csrf.disable())
        .cors(Customizer.withDefaults())
        .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .exceptionHandling(
            eh ->
                eh.authenticationEntryPoint(
                    (req, res, ex) -> {
                      res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                      res.setContentType("application/json");
                      res.getWriter()
                          .write("{\"code\":\"UNAUTHORIZED\",\"error\":\"Authentication required\"}");
                    }))
        .authorizeHttpRequests(
            rules ->
                rules
                    .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                    .requestMatchers(HttpMethod.GET, "/health", "/leaderboard").permitAll()
                    .requestMatchers(
                        HttpMethod.POST, "/runs", "/runs/start", "/auth/signup", "/auth/login")
                    .permitAll()
                    .anyRequest()
                    .authenticated());
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(ApiProperties properties) {
    CorsConfiguration cors = new CorsConfiguration();
    cors.setAllowedOrigins(properties.corsAllowedOrigins());
    cors.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
    cors.setAllowedHeaders(
        List.of(
            "Authorization", "Content-Type", "X-Dev-User", "X-Dev-Name", "sentry-trace", "baggage"));
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", cors);
    return source;
  }
}
