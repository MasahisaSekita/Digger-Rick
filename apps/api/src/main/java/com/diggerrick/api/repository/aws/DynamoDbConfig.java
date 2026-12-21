package com.diggerrick.api.repository.aws;

import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.RunHistoryPageResponse;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.domain.UserAccount;
import com.diggerrick.api.repository.FriendshipRepository;
import com.diggerrick.api.repository.PlayerProfileRepository;
import com.diggerrick.api.repository.RunRepository;
import com.diggerrick.api.repository.UserAccountRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import com.diggerrick.api.service.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.retries.DefaultRetryStrategy;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.DynamoDbClientBuilder;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.BatchWriteItemRequest;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.DeleteItemRequest;
import software.amazon.awssdk.services.dynamodb.model.DeleteRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.Put;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;
import software.amazon.awssdk.services.dynamodb.model.PutRequest;
import software.amazon.awssdk.services.dynamodb.model.QueryRequest;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItem;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItemsRequest;
import software.amazon.awssdk.services.dynamodb.model.TransactionCanceledException;
import software.amazon.awssdk.services.dynamodb.model.WriteRequest;

/**
 * AWS DynamoDB single-table persistence for `--spring.profiles.active=aws`.
 * Table keys (`PK` HASH, `SK` RANGE) + 1 global secondary index (`GSI1`: `GSI1PK` HASH, `GSI1SK` RANGE):
 * - Profile:     PK=PROFILE#<userId>         SK=META                (GSI1PK=HANDLE#<lower>, GSI1SK=PROFILE)
 * - Friend code: PK=FCODE#<upperCode>        SK=LOOKUP
 * - Account:     PK=ACCT#USER#<lowerName>    SK=META                (GSI1PK=ACCT#UID#<userId>, GSI1SK=META)
 * - Run record:  PK=RUN#<runId>              SK=META                (GSI1PK=USER_RUNS#<userId>, GSI1SK=<lbSk>)
 * - Global LB:   PK=LB#GLOBAL                SK=<lbSk>
 * - Daily LB:    PK=LB#DAILY#<yyyy-MM-dd>    SK=<lbSk>
 * - Friendship:  PK=FRIENDSHIP#<id>          SK=META
 * - Friend pair: PK=FRIENDPAIR#<min>#<max>   SK=META
 * - User friend: PK=USER_FRIENDS#<userId>    SK=F#<friendshipId>
 */
@Configuration
@Profile("aws")
public class DynamoDbConfig {

  @Bean
  DynamoDbClient dynamoDbClient(
      @Value("${digger.aws.region:us-east-1}") String region,
      @Value("${digger.aws.dynamodb-endpoint:}") String endpointOverride) {
    ClientOverrideConfiguration overrideConfig =
        ClientOverrideConfiguration.builder()
            .apiCallTimeout(Duration.ofSeconds(8))
            .apiCallAttemptTimeout(Duration.ofSeconds(3))
            .retryStrategy(
                DefaultRetryStrategy.standardStrategyBuilder().maxAttempts(3).build())
            .build();
    DynamoDbClientBuilder builder =
        DynamoDbClient.builder().region(Region.of(region)).overrideConfiguration(overrideConfig);
    if (endpointOverride != null && !endpointOverride.isBlank()) {
      builder.endpointOverride(URI.create(endpointOverride.trim()));
    }
    return builder.build();
  }

  static Map<String, AttributeValue> key(String pk, String sk) {
    return Map.of("PK", s(pk), "SK", s(sk));
  }

  static AttributeValue s(String val) {
    return AttributeValue.builder().s(val).build();
  }

  static AttributeValue n(long val) {
    return AttributeValue.builder().n(String.valueOf(val)).build();
  }

  static TransactWriteItem transactPut(String tableName, Map<String, AttributeValue> item) {
    return TransactWriteItem.builder()
        .put(Put.builder().tableName(tableName).item(item).build())
        .build();
  }

  static TransactWriteItem transactPut(
      String tableName,
      Map<String, AttributeValue> item,
      String conditionExpression,
      Map<String, AttributeValue> expressionValues) {
    Put.Builder put =
        Put.builder()
            .tableName(tableName)
            .item(item)
            .conditionExpression(conditionExpression);
    if (expressionValues != null && !expressionValues.isEmpty()) {
      put.expressionAttributeValues(expressionValues);
    }
    return TransactWriteItem.builder().put(put.build()).build();
  }

  static boolean isConditionalCheckCanceled(TransactionCanceledException ex) {
    return ex.hasCancellationReasons()
        && ex.cancellationReasons().stream()
            .anyMatch(r -> "ConditionalCheckFailed".equals(r.code()));
  }

  static String serialize(ObjectMapper mapper, Object obj) {
    try {
      return mapper.writeValueAsString(obj);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException("Failed to serialize DynamoDB payload", ex);
    }
  }

  static <T> T deserialize(ObjectMapper mapper, Map<String, AttributeValue> item, Class<T> type) {
    AttributeValue payload = item.get("payload");
    if (payload == null || payload.s() == null) {
      throw new IllegalStateException("Missing payload attribute in DynamoDB item");
    }
    try {
      return mapper.readValue(payload.s(), type);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException("Failed to deserialize DynamoDB payload", ex);
    }
  }

  static Optional<Map<String, AttributeValue>> getItem(
      DynamoDbClient client, String tableName, String pk, String sk) {
    var resp =
        client.getItem(GetItemRequest.builder().tableName(tableName).key(key(pk, sk)).build());
    if (!resp.hasItem() || resp.item().isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(resp.item());
  }

  static void batchWrite(
      DynamoDbClient client, String tableName, List<WriteRequest> writeRequests) {
    if (writeRequests.isEmpty()) return;
    client.batchWriteItem(
        BatchWriteItemRequest.builder().requestItems(Map.of(tableName, writeRequests)).build());
  }

  static WriteRequest putWrite(Map<String, AttributeValue> item) {
    return WriteRequest.builder().putRequest(PutRequest.builder().item(item).build()).build();
  }

  static WriteRequest deleteWrite(String pk, String sk) {
    return WriteRequest.builder()
        .deleteRequest(DeleteRequest.builder().key(key(pk, sk)).build())
        .build();
  }
}

@Repository
@Profile("aws")
class DynamoRunRepository implements RunRepository {
  private static final Comparator<RunRecord> LEADERBOARD_ORDER =
      Comparator.comparingLong(RunRecord::score)
          .reversed()
          .thenComparing(Comparator.comparingInt(RunRecord::depthMeters).reversed())
          .thenComparing(RunRecord::durationSeconds);

  private static final Comparator<RunRecord> RECENT_ORDER =
      Comparator.comparing(
              (RunRecord r) -> r.playedAt() != null ? r.playedAt() : "",
              Comparator.reverseOrder())
          .thenComparing(
              r -> r.submittedAt() != null ? r.submittedAt() : Instant.EPOCH,
              Comparator.reverseOrder());

  private final DynamoDbClient client;
  private final ObjectMapper mapper;
  private final String tableName;

  DynamoRunRepository(
      DynamoDbClient client,
      ObjectMapper mapper,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.client = client;
    this.mapper = mapper;
    this.tableName = tableName;
  }

  @Override
  public void save(RunRecord run) {
    String payload = DynamoDbConfig.serialize(mapper, run);
    String sk = leaderboardSortKey(run);

    List<WriteRequest> writes = new ArrayList<>(3);
    writes.add(DynamoDbConfig.putWrite(buildMetaItem(run, payload, sk)));
    writes.add(DynamoDbConfig.putWrite(buildGlobalItem(payload, sk)));

    if (run.dateTag() != null && !run.dateTag().isBlank()) {
      writes.add(DynamoDbConfig.putWrite(buildDailyItem(run.dateTag().trim(), payload, sk)));
    }

    DynamoDbConfig.batchWrite(client, tableName, writes);
  }

  @Override
  public boolean createIfAbsent(RunRecord run) {
    return writeRunTransaction(run, "attribute_not_exists(PK)", null);
  }

  @Override
  public boolean claimRun(RunRecord run) {
    return writeRunTransaction(
        run,
        "attribute_not_exists(PK) OR begins_with(ownerUserId, :guestPrefix)",
        Map.of(":guestPrefix", DynamoDbConfig.s("guest-")));
  }

  private boolean writeRunTransaction(
      RunRecord run,
      String metaCondition,
      Map<String, AttributeValue> conditionValues) {
    String payload = DynamoDbConfig.serialize(mapper, run);
    String sk = leaderboardSortKey(run);

    List<TransactWriteItem> items = new ArrayList<>(3);
    items.add(
        DynamoDbConfig.transactPut(
            tableName, buildMetaItem(run, payload, sk), metaCondition, conditionValues));
    items.add(DynamoDbConfig.transactPut(tableName, buildGlobalItem(payload, sk)));
    if (run.dateTag() != null && !run.dateTag().isBlank()) {
      items.add(
          DynamoDbConfig.transactPut(
              tableName, buildDailyItem(run.dateTag().trim(), payload, sk)));
    }

    try {
      client.transactWriteItems(TransactWriteItemsRequest.builder().transactItems(items).build());
      return true;
    } catch (TransactionCanceledException ex) {
      if (DynamoDbConfig.isConditionalCheckCanceled(ex)) {
        return false;
      }
      throw ex;
    }
  }

  private static Map<String, AttributeValue> buildMetaItem(
      RunRecord run, String payload, String sk) {
    Map<String, AttributeValue> metaItem = new HashMap<>();
    metaItem.put("PK", DynamoDbConfig.s("RUN#" + run.runId()));
    metaItem.put("SK", DynamoDbConfig.s("META"));
    metaItem.put("GSI1PK", DynamoDbConfig.s("USER_RUNS#" + run.userId()));
    metaItem.put("GSI1SK", DynamoDbConfig.s(sk));
    metaItem.put("ownerUserId", DynamoDbConfig.s(run.userId()));
    metaItem.put("payload", DynamoDbConfig.s(payload));
    return metaItem;
  }

  private static Map<String, AttributeValue> buildGlobalItem(String payload, String sk) {
    Map<String, AttributeValue> globalItem = new HashMap<>();
    globalItem.put("PK", DynamoDbConfig.s("LB#GLOBAL"));
    globalItem.put("SK", DynamoDbConfig.s(sk));
    globalItem.put("payload", DynamoDbConfig.s(payload));
    return globalItem;
  }

  private static Map<String, AttributeValue> buildDailyItem(
      String dateTag, String payload, String sk) {
    Map<String, AttributeValue> dailyItem = new HashMap<>();
    dailyItem.put("PK", DynamoDbConfig.s("LB#DAILY#" + dateTag));
    dailyItem.put("SK", DynamoDbConfig.s(sk));
    dailyItem.put("payload", DynamoDbConfig.s(payload));
    return dailyItem;
  }

  @Override
  public Optional<RunRecord> findByRunId(String runId) {
    return DynamoDbConfig.getItem(client, tableName, "RUN#" + runId, "META")
        .map(item -> DynamoDbConfig.deserialize(mapper, item, RunRecord.class));
  }

  @Override
  public List<RunRecord> findTopGlobal(int limit) {
    return queryLeaderboardPartition("LB#GLOBAL", limit);
  }

  @Override
  public List<RunRecord> findTopByDate(String dateTag, int limit) {
    return queryLeaderboardPartition("LB#DAILY#" + dateTag, limit);
  }

  @Override
  public List<RunRecord> findTopByUsers(Set<String> userIds, int limit) {
    if (userIds == null || userIds.isEmpty()) return List.of();
    List<RunRecord> merged = new ArrayList<>();
    for (String uid : userIds) {
      var resp =
          client.query(
              QueryRequest.builder()
                  .tableName(tableName)
                  .indexName("GSI1")
                  .keyConditionExpression("GSI1PK = :pk")
                  .expressionAttributeValues(Map.of(":pk", DynamoDbConfig.s("USER_RUNS#" + uid)))
                  .scanIndexForward(false)
                  .limit(limit)
                  .build());
      for (var item : resp.items()) {
        merged.add(DynamoDbConfig.deserialize(mapper, item, RunRecord.class));
      }
    }
    return merged.stream().sorted(LEADERBOARD_ORDER).limit(limit).toList();
  }

  @Override
  public RunHistoryPageResponse findRunsByUser(String userId, int limit, String cursor) {
    if (userId == null || userId.isBlank() || limit <= 0) {
      return new RunHistoryPageResponse(List.of(), null, false);
    }

    QueryRequest.Builder query =
        QueryRequest.builder()
            .tableName(tableName)
            .indexName("GSI1")
            .keyConditionExpression("GSI1PK = :pk")
            .expressionAttributeValues(Map.of(":pk", DynamoDbConfig.s("USER_RUNS#" + userId)))
            .scanIndexForward(false)
            .limit(limit);

    if (cursor != null && !cursor.isBlank()) {
      query.exclusiveStartKey(decodeCursor(cursor));
    }

    var resp = client.query(query.build());
    List<RunRecord> rows = new ArrayList<>(resp.items().size());
    for (var item : resp.items()) {
      rows.add(DynamoDbConfig.deserialize(mapper, item, RunRecord.class));
    }
    rows.sort(RECENT_ORDER);

    boolean hasMore = resp.hasLastEvaluatedKey() && !resp.lastEvaluatedKey().isEmpty();
    String nextCursor = hasMore ? encodeCursor(resp.lastEvaluatedKey()) : null;
    return new RunHistoryPageResponse(rows, nextCursor, hasMore);
  }

  private String encodeCursor(Map<String, AttributeValue> key) {
    Map<String, String> flat = new HashMap<>();
    for (var entry : key.entrySet()) {
      if (entry.getValue() != null && entry.getValue().s() != null) {
        flat.put(entry.getKey(), entry.getValue().s());
      }
    }
    String json = DynamoDbConfig.serialize(mapper, flat);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8));
  }

  private Map<String, AttributeValue> decodeCursor(String rawCursor) {
    try {
      byte[] decoded = Base64.getUrlDecoder().decode(rawCursor.trim());
      Map<String, String> flat =
          mapper.readValue(decoded, new TypeReference<Map<String, String>>() {});
      if (flat.isEmpty() || !flat.containsKey("PK") || !flat.containsKey("GSI1PK")) {
        throw new IllegalArgumentException("Invalid pagination cursor");
      }
      Map<String, AttributeValue> out = new HashMap<>();
      for (var entry : flat.entrySet()) {
        if (entry.getValue() != null) {
          out.put(entry.getKey(), DynamoDbConfig.s(entry.getValue()));
        }
      }
      return out;
    } catch (IllegalArgumentException ex) {
      throw ex;
    } catch (Exception ex) {
      throw new IllegalArgumentException("Invalid pagination cursor");
    }
  }

  private List<RunRecord> queryLeaderboardPartition(String pk, int limit) {
    var resp =
        client.query(
            QueryRequest.builder()
                .tableName(tableName)
                .keyConditionExpression("PK = :pk")
                .expressionAttributeValues(Map.of(":pk", DynamoDbConfig.s(pk)))
                .scanIndexForward(false)
                .limit(limit)
                .build());
    List<RunRecord> rows = new ArrayList<>(resp.items().size());
    for (var item : resp.items()) {
      rows.add(DynamoDbConfig.deserialize(mapper, item, RunRecord.class));
    }
    return rows.stream().sorted(LEADERBOARD_ORDER).limit(limit).toList();
  }

  private static String leaderboardSortKey(RunRecord run) {
    long score = Math.max(0L, run.score());
    int depth = Math.max(0, run.depthMeters());
    return String.format("%020d#%010d#%s", score, depth, run.runId());
  }
}

@Repository
@Profile("aws")
class DynamoPlayerProfileRepository implements PlayerProfileRepository {
  record ProfileSnapshot(
      String userId,
      String handle,
      String displayName,
      String friendCode,
      int bestDepth,
      long bestScore,
      double bestEnlightenedSeconds,
      int totalRuns,
      int totalEscapes,
      Map<CauseOfEnd, Integer> causeCounts,
      Map<CauseOfEnd, Long> depthByCause,
      Map<StratumId, Integer> deathsByZone,
      List<RunRecord> recentRuns,
      Instant updatedAt,
      long version) {
    static ProfileSnapshot from(PlayerProfile p, long versionOverride) {
      return new ProfileSnapshot(
          p.getUserId(),
          p.getHandle(),
          p.getDisplayName(),
          p.getFriendCode(),
          p.getBestDepth(),
          p.getBestScore(),
          p.getBestEnlightenedSeconds(),
          p.getTotalRuns(),
          p.getTotalEscapes(),
          p.getCauseCounts(),
          p.getDepthByCause(),
          p.getDeathsByZone(),
          p.getRecentRuns(),
          p.getUpdatedAt(),
          versionOverride);
    }

    PlayerProfile toProfile(long itemVersion) {
      PlayerProfile p = new PlayerProfile(userId, handle, displayName, friendCode);
      p.restoreStats(
          bestDepth,
          bestScore,
          bestEnlightenedSeconds,
          totalRuns,
          totalEscapes,
          causeCounts,
          depthByCause,
          deathsByZone,
          recentRuns,
          updatedAt);
      p.setVersion(Math.max(version, itemVersion));
      return p;
    }
  }

  private final DynamoDbClient client;
  private final ObjectMapper mapper;
  private final String tableName;

  DynamoPlayerProfileRepository(
      DynamoDbClient client,
      ObjectMapper mapper,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.client = client;
    this.mapper = mapper;
    this.tableName = tableName;
  }

  private PlayerProfile decodeProfileItem(Map<String, AttributeValue> item) {
    ProfileSnapshot snap = DynamoDbConfig.deserialize(mapper, item, ProfileSnapshot.class);
    long itemVersion = 0L;
    AttributeValue verAttr = item.get("version");
    if (verAttr != null && verAttr.n() != null) {
      itemVersion = Long.parseLong(verAttr.n());
    }
    return snap.toProfile(itemVersion);
  }

  @Override
  public Optional<PlayerProfile> findByUserId(String userId) {
    return DynamoDbConfig.getItem(client, tableName, "PROFILE#" + userId, "META")
        .map(this::decodeProfileItem);
  }

  @Override
  public Optional<PlayerProfile> findByHandle(String handle) {
    if (handle == null || handle.isBlank()) return Optional.empty();
    String target = handle.trim().toLowerCase(Locale.ROOT);
    var resp =
        client.query(
            QueryRequest.builder()
                .tableName(tableName)
                .indexName("GSI1")
                .keyConditionExpression("GSI1PK = :pk AND GSI1SK = :sk")
                .expressionAttributeValues(
                    Map.of(
                        ":pk", DynamoDbConfig.s("HANDLE#" + target),
                        ":sk", DynamoDbConfig.s("PROFILE")))
                .limit(1)
                .build());
    if (resp.items().isEmpty()) return Optional.empty();
    return Optional.of(decodeProfileItem(resp.items().get(0)));
  }

  @Override
  public Optional<PlayerProfile> findByFriendCode(String friendCode) {
    if (friendCode == null || friendCode.isBlank()) return Optional.empty();
    String target = friendCode.trim().toUpperCase(Locale.ROOT);
    Optional<Map<String, AttributeValue>> lookup =
        DynamoDbConfig.getItem(client, tableName, "FCODE#" + target, "LOOKUP");
    if (lookup.isEmpty()) return Optional.empty();
    AttributeValue uidAttr = lookup.get().get("userId");
    if (uidAttr == null || uidAttr.s() == null) return Optional.empty();
    return findByUserId(uidAttr.s());
  }

  @Override
  public PlayerProfile save(PlayerProfile profile) {
    long expectedVersion = profile.getVersion();
    long nextVersion = expectedVersion + 1;
    String payload = DynamoDbConfig.serialize(mapper, ProfileSnapshot.from(profile, nextVersion));

    Map<String, AttributeValue> profileItem = new HashMap<>();
    profileItem.put("PK", DynamoDbConfig.s("PROFILE#" + profile.getUserId()));
    profileItem.put("SK", DynamoDbConfig.s("META"));
    profileItem.put(
        "GSI1PK", DynamoDbConfig.s("HANDLE#" + profile.getHandle().toLowerCase(Locale.ROOT)));
    profileItem.put("GSI1SK", DynamoDbConfig.s("PROFILE"));
    profileItem.put("version", DynamoDbConfig.n(nextVersion));
    profileItem.put("payload", DynamoDbConfig.s(payload));

    String condition =
        expectedVersion == 0L
            ? "attribute_not_exists(PK) OR attribute_not_exists(version) OR version = :expected"
            : "version = :expected";
    Map<String, AttributeValue> exprValues = Map.of(":expected", DynamoDbConfig.n(expectedVersion));

    List<TransactWriteItem> items = new ArrayList<>(2);
    items.add(DynamoDbConfig.transactPut(tableName, profileItem, condition, exprValues));

    if (profile.getFriendCode() != null && !profile.getFriendCode().isBlank()) {
      Map<String, AttributeValue> codeItem = new HashMap<>();
      codeItem.put(
          "PK", DynamoDbConfig.s("FCODE#" + profile.getFriendCode().toUpperCase(Locale.ROOT)));
      codeItem.put("SK", DynamoDbConfig.s("LOOKUP"));
      codeItem.put("userId", DynamoDbConfig.s(profile.getUserId()));
      items.add(DynamoDbConfig.transactPut(tableName, codeItem));
    }

    try {
      client.transactWriteItems(TransactWriteItemsRequest.builder().transactItems(items).build());
    } catch (TransactionCanceledException ex) {
      if (DynamoDbConfig.isConditionalCheckCanceled(ex)) {
        throw new ApiException(
            HttpStatus.CONFLICT,
            "PROFILE_CONFLICT",
            "Profile was updated concurrently; please retry");
      }
      throw ex;
    }

    profile.setVersion(nextVersion);
    return profile;
  }
}

@Repository
@Profile("aws")
class DynamoFriendshipRepository implements FriendshipRepository {
  private final DynamoDbClient client;
  private final ObjectMapper mapper;
  private final String tableName;

  DynamoFriendshipRepository(
      DynamoDbClient client,
      ObjectMapper mapper,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.client = client;
    this.mapper = mapper;
    this.tableName = tableName;
  }

  @Override
  public FriendshipRecord save(FriendshipRecord record) {
    String payload = DynamoDbConfig.serialize(mapper, record);
    List<WriteRequest> writes = new ArrayList<>(4);

    writes.add(
        DynamoDbConfig.putWrite(
            Map.of(
                "PK", DynamoDbConfig.s("FRIENDSHIP#" + record.friendshipId()),
                "SK", DynamoDbConfig.s("META"),
                "payload", DynamoDbConfig.s(payload))));

    writes.add(
        DynamoDbConfig.putWrite(
            Map.of(
                "PK", DynamoDbConfig.s(pairPk(record.requesterUserId(), record.addresseeUserId())),
                "SK", DynamoDbConfig.s("META"),
                "payload", DynamoDbConfig.s(payload))));

    writes.add(
        DynamoDbConfig.putWrite(
            Map.of(
                "PK", DynamoDbConfig.s("USER_FRIENDS#" + record.requesterUserId()),
                "SK", DynamoDbConfig.s("F#" + record.friendshipId()),
                "payload", DynamoDbConfig.s(payload))));

    writes.add(
        DynamoDbConfig.putWrite(
            Map.of(
                "PK", DynamoDbConfig.s("USER_FRIENDS#" + record.addresseeUserId()),
                "SK", DynamoDbConfig.s("F#" + record.friendshipId()),
                "payload", DynamoDbConfig.s(payload))));

    DynamoDbConfig.batchWrite(client, tableName, writes);
    return record;
  }

  @Override
  public boolean createPendingIfAbsent(FriendshipRecord record) {
    String payload = DynamoDbConfig.serialize(mapper, record);
    List<TransactWriteItem> items =
        List.of(
            DynamoDbConfig.transactPut(
                tableName,
                Map.of(
                    "PK", DynamoDbConfig.s("FRIENDSHIP#" + record.friendshipId()),
                    "SK", DynamoDbConfig.s("META"),
                    "payload", DynamoDbConfig.s(payload))),
            DynamoDbConfig.transactPut(
                tableName,
                Map.of(
                    "PK",
                    DynamoDbConfig.s(pairPk(record.requesterUserId(), record.addresseeUserId())),
                    "SK",
                    DynamoDbConfig.s("META"),
                    "payload",
                    DynamoDbConfig.s(payload)),
                "attribute_not_exists(PK)",
                null),
            DynamoDbConfig.transactPut(
                tableName,
                Map.of(
                    "PK", DynamoDbConfig.s("USER_FRIENDS#" + record.requesterUserId()),
                    "SK", DynamoDbConfig.s("F#" + record.friendshipId()),
                    "payload", DynamoDbConfig.s(payload))),
            DynamoDbConfig.transactPut(
                tableName,
                Map.of(
                    "PK", DynamoDbConfig.s("USER_FRIENDS#" + record.addresseeUserId()),
                    "SK", DynamoDbConfig.s("F#" + record.friendshipId()),
                    "payload", DynamoDbConfig.s(payload))));

    try {
      client.transactWriteItems(TransactWriteItemsRequest.builder().transactItems(items).build());
      return true;
    } catch (TransactionCanceledException ex) {
      if (DynamoDbConfig.isConditionalCheckCanceled(ex)) {
        return false;
      }
      throw ex;
    }
  }

  @Override
  public Optional<FriendshipRecord> findById(String friendshipId) {
    return DynamoDbConfig.getItem(client, tableName, "FRIENDSHIP#" + friendshipId, "META")
        .map(item -> DynamoDbConfig.deserialize(mapper, item, FriendshipRecord.class));
  }

  @Override
  public Optional<FriendshipRecord> findBetweenUsers(String userA, String userB) {
    return DynamoDbConfig.getItem(client, tableName, pairPk(userA, userB), "META")
        .map(item -> DynamoDbConfig.deserialize(mapper, item, FriendshipRecord.class));
  }

  @Override
  public List<FriendshipRecord> findAllForUser(String userId) {
    var resp =
        client.query(
            QueryRequest.builder()
                .tableName(tableName)
                .keyConditionExpression("PK = :pk")
                .expressionAttributeValues(
                    Map.of(":pk", DynamoDbConfig.s("USER_FRIENDS#" + userId)))
                .build());
    List<FriendshipRecord> out = new ArrayList<>(resp.items().size());
    for (var item : resp.items()) {
      out.add(DynamoDbConfig.deserialize(mapper, item, FriendshipRecord.class));
    }
    return out;
  }

  @Override
  public void deleteById(String friendshipId) {
    Optional<FriendshipRecord> existing = findById(friendshipId);
    if (existing.isEmpty()) {
      client.deleteItem(
          DeleteItemRequest.builder()
              .tableName(tableName)
              .key(DynamoDbConfig.key("FRIENDSHIP#" + friendshipId, "META"))
              .build());
      return;
    }
    FriendshipRecord rec = existing.get();
    DynamoDbConfig.batchWrite(
        client,
        tableName,
        List.of(
            DynamoDbConfig.deleteWrite("FRIENDSHIP#" + friendshipId, "META"),
            DynamoDbConfig.deleteWrite(
                pairPk(rec.requesterUserId(), rec.addresseeUserId()), "META"),
            DynamoDbConfig.deleteWrite(
                "USER_FRIENDS#" + rec.requesterUserId(), "F#" + friendshipId),
            DynamoDbConfig.deleteWrite(
                "USER_FRIENDS#" + rec.addresseeUserId(), "F#" + friendshipId)));
  }

  private static String pairPk(String userA, String userB) {
    return userA.compareTo(userB) <= 0
        ? "FRIENDPAIR#" + userA + "#" + userB
        : "FRIENDPAIR#" + userB + "#" + userA;
  }
}

@Repository
@Profile("aws")
class DynamoUserAccountRepository implements UserAccountRepository {
  private final DynamoDbClient client;
  private final ObjectMapper mapper;
  private final String tableName;

  DynamoUserAccountRepository(
      DynamoDbClient client,
      ObjectMapper mapper,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.client = client;
    this.mapper = mapper;
    this.tableName = tableName;
  }

  @Override
  public Optional<UserAccount> findByUsername(String username) {
    if (username == null || username.isBlank()) return Optional.empty();
    String key = "ACCT#USER#" + username.trim().toLowerCase(Locale.ROOT);
    return DynamoDbConfig.getItem(client, tableName, key, "META")
        .map(item -> DynamoDbConfig.deserialize(mapper, item, UserAccount.class));
  }

  @Override
  public Optional<UserAccount> findByUserId(String userId) {
    if (userId == null || userId.isBlank()) return Optional.empty();
    var resp =
        client.query(
            QueryRequest.builder()
                .tableName(tableName)
                .indexName("GSI1")
                .keyConditionExpression("GSI1PK = :pk AND GSI1SK = :sk")
                .expressionAttributeValues(
                    Map.of(
                        ":pk", DynamoDbConfig.s("ACCT#UID#" + userId),
                        ":sk", DynamoDbConfig.s("META")))
                .limit(1)
                .build());
    if (resp.items().isEmpty()) return Optional.empty();
    return Optional.of(DynamoDbConfig.deserialize(mapper, resp.items().get(0), UserAccount.class));
  }

  @Override
  public UserAccount save(UserAccount account) {
    String payload = DynamoDbConfig.serialize(mapper, account);
    client.putItem(
        PutItemRequest.builder()
            .tableName(tableName)
            .item(accountItem(account, payload))
            .build());
    return account;
  }

  @Override
  public boolean createIfAbsent(UserAccount account) {
    String payload = DynamoDbConfig.serialize(mapper, account);
    try {
      client.putItem(
          PutItemRequest.builder()
              .tableName(tableName)
              .item(accountItem(account, payload))
              .conditionExpression("attribute_not_exists(PK)")
              .build());
      return true;
    } catch (ConditionalCheckFailedException ex) {
      return false;
    }
  }

  private static Map<String, AttributeValue> accountItem(UserAccount account, String payload) {
    return Map.of(
        "PK", DynamoDbConfig.s("ACCT#USER#" + account.usernameLower()),
        "SK", DynamoDbConfig.s("META"),
        "GSI1PK", DynamoDbConfig.s("ACCT#UID#" + account.userId()),
        "GSI1SK", DynamoDbConfig.s("META"),
        "payload", DynamoDbConfig.s(payload));
  }
}
