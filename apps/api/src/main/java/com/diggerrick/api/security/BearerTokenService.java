package com.diggerrick.api.security;

import com.diggerrick.api.config.ApiProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

/** Issues and verifies HMAC-SHA256 signed bearer auth tokens and anti-cheat run session tokens. */
@Service
public class BearerTokenService {
  private static final Base64.Encoder B64_URL_ENC = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder B64_URL_DEC = Base64.getUrlDecoder();
  private static final String HEADER_B64 =
      B64_URL_ENC.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
  private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};
  private static final long RUN_TOKEN_TTL_SECONDS = 7L * 24L * 3600L;

  public record RunTokenClaims(String runId, String userId, long issuedAtMillis, long expiresAtSec) {}

  private final byte[] secretKeyBytes;
  private final long ttlSeconds;
  private final ObjectMapper objectMapper;

  public BearerTokenService(ApiProperties properties, ObjectMapper objectMapper) {
    this(properties, objectMapper, null);
  }

  @Autowired
  public BearerTokenService(
      ApiProperties properties, ObjectMapper objectMapper, Environment environment) {
    this.objectMapper = objectMapper;
    this.ttlSeconds = properties.auth().tokenTtlSeconds();

    String configured = properties.auth().tokenSecret();
    boolean isAwsProfile =
        environment != null && environment.acceptsProfiles(Profiles.of("aws"));

    if (configured != null && !configured.isBlank() && configured.length() >= 32) {
      this.secretKeyBytes = configured.getBytes(StandardCharsets.UTF_8);
    } else if (isAwsProfile) {
      throw new IllegalStateException(
          "DIGGER_AUTH_SECRET (digger.auth.token-secret) must be configured with at least 32"
              + " characters when the 'aws' profile is active");
    } else {
      byte[] ephemeral = new byte[32];
      new SecureRandom().nextBytes(ephemeral);
      this.secretKeyBytes = ephemeral;
    }
  }

  public String issueToken(String userId, String displayName) {
    long nowSec = Instant.now().getEpochSecond();
    Map<String, Object> payload = new HashMap<>();
    payload.put("typ", "auth");
    payload.put("sub", userId);
    payload.put("name", displayName != null ? displayName : userId);
    payload.put("iat", nowSec);
    payload.put("exp", nowSec + ttlSeconds);
    return signClaims(payload);
  }

  public String issueRunToken(String runId, String userId, Instant issuedAt) {
    long issuedAtMs = issuedAt.toEpochMilli();
    long nowSec = issuedAt.getEpochSecond();
    Map<String, Object> payload = new HashMap<>();
    payload.put("typ", "run");
    payload.put("rid", runId);
    if (userId != null && !userId.isBlank()) {
      payload.put("sub", userId);
    }
    payload.put("iatMs", issuedAtMs);
    payload.put("exp", nowSec + RUN_TOKEN_TTL_SECONDS);
    return signClaims(payload);
  }

  public Optional<CurrentPlayer> verifyToken(String token) {
    return verifyAndDecode(token)
        .flatMap(
            claims -> {
              Object typ = claims.get("typ");
              if (typ != null && !"auth".equals(typ)) {
                return Optional.empty();
              }
              Object subObj = claims.get("sub");
              Object expObj = claims.get("exp");
              if (!(subObj instanceof String userId)
                  || userId.isBlank()
                  || !(expObj instanceof Number expNum)) {
                return Optional.empty();
              }
              if (expNum.longValue() <= Instant.now().getEpochSecond()) {
                return Optional.empty();
              }

              String displayName =
                  claims.get("name") instanceof String s && !s.isBlank() ? s : userId;
              return Optional.of(new CurrentPlayer(userId, displayName));
            });
  }

  public Optional<RunTokenClaims> verifyRunToken(String token) {
    return verifyAndDecode(token)
        .flatMap(
            claims -> {
              if (!"run".equals(claims.get("typ"))) {
                return Optional.empty();
              }
              if (!(claims.get("rid") instanceof String runId) || runId.isBlank()) {
                return Optional.empty();
              }
              if (!(claims.get("iatMs") instanceof Number iatMsNum)
                  || !(claims.get("exp") instanceof Number expNum)) {
                return Optional.empty();
              }
              if (expNum.longValue() <= Instant.now().getEpochSecond()) {
                return Optional.empty();
              }
              String userId =
                  claims.get("sub") instanceof String s && !s.isBlank() ? s : null;
              return Optional.of(
                  new RunTokenClaims(runId, userId, iatMsNum.longValue(), expNum.longValue()));
            });
  }

  private String signClaims(Map<String, Object> payload) {
    try {
      String payloadB64 = B64_URL_ENC.encodeToString(objectMapper.writeValueAsBytes(payload));
      String signingInput = HEADER_B64 + "." + payloadB64;
      String sigB64 = B64_URL_ENC.encodeToString(hmacSha256(signingInput));
      return signingInput + "." + sigB64;
    } catch (Exception ex) {
      throw new IllegalStateException("Failed to issue signed token", ex);
    }
  }

  private Optional<Map<String, Object>> verifyAndDecode(String token) {
    if (token == null || token.isBlank()) return Optional.empty();
    String[] parts = token.split("\\.");
    if (parts.length != 3 || !HEADER_B64.equals(parts[0])) {
      return Optional.empty();
    }
    try {
      String signingInput = parts[0] + "." + parts[1];
      byte[] expectedSig = hmacSha256(signingInput);
      byte[] actualSig = B64_URL_DEC.decode(parts[2]);
      if (!MessageDigest.isEqual(expectedSig, actualSig)) {
        return Optional.empty();
      }
      byte[] payloadBytes = B64_URL_DEC.decode(parts[1]);
      return Optional.of(objectMapper.readValue(payloadBytes, MAP_TYPE));
    } catch (Exception ex) {
      return Optional.empty();
    }
  }

  private byte[] hmacSha256(String data) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secretKeyBytes, "HmacSHA256"));
    return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
  }
}
