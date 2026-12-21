package com.diggerrick.api.repository.aws;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.RunHistoryPageResponse;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.domain.UserAccount;
import com.diggerrick.api.service.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.BatchWriteItemRequest;
import software.amazon.awssdk.services.dynamodb.model.BatchWriteItemResponse;
import software.amazon.awssdk.services.dynamodb.model.CancellationReason;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemResponse;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;
import software.amazon.awssdk.services.dynamodb.model.PutItemResponse;
import software.amazon.awssdk.services.dynamodb.model.QueryRequest;
import software.amazon.awssdk.services.dynamodb.model.QueryResponse;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItemsRequest;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItemsResponse;
import software.amazon.awssdk.services.dynamodb.model.TransactionCanceledException;

class DynamoDbMappingTest {

  private final ObjectMapper mapper =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  @Test
  void roundTripsRunProfileAccountAndFriendshipIntoSingleTableItems() {
    DynamoDbClient client = mock(DynamoDbClient.class);
    when(client.batchWriteItem(any(BatchWriteItemRequest.class)))
        .thenReturn(BatchWriteItemResponse.builder().build());
    when(client.transactWriteItems(any(TransactWriteItemsRequest.class)))
        .thenReturn(TransactWriteItemsResponse.builder().build());
    when(client.putItem(any(PutItemRequest.class))).thenReturn(PutItemResponse.builder().build());

    // 1. Run persistence writes RUN#<id>, LB#GLOBAL, LB#DAILY#<date>
    DynamoRunRepository runRepo = new DynamoRunRepository(client, mapper, "digger-rick-main");
    RunRecord run =
        new RunRecord(
            "run_abc",
            "usr_1",
            "Digger Rick",
            "rick",
            482,
            110.4,
            1083,
            78,
            489_124,
            14,
            false,
            2,
            41.3,
            14.0,
            41.0,
            StratumId.BEDROCK,
            CauseOfEnd.DYNAMITE,
            "2026-12-06T01:00:00Z",
            "2026-12-06",
            Instant.now(),
            false);
    assertTrue(runRepo.createIfAbsent(run));

    ArgumentCaptor<TransactWriteItemsRequest> runTxCap =
        ArgumentCaptor.forClass(TransactWriteItemsRequest.class);
    verify(client).transactWriteItems(runTxCap.capture());
    var runWrites = runTxCap.getValue().transactItems();
    assertEquals(3, runWrites.size());
    assertEquals("attribute_not_exists(PK)", runWrites.get(0).put().conditionExpression());

    Map<String, AttributeValue> storedMeta = runWrites.get(0).put().item();
    assertEquals("RUN#run_abc", storedMeta.get("PK").s());
    assertEquals("USER_RUNS#usr_1", storedMeta.get("GSI1PK").s());
    assertEquals("usr_1", storedMeta.get("ownerUserId").s());

    when(client.getItem(any(GetItemRequest.class)))
        .thenReturn(GetItemResponse.builder().item(storedMeta).build());
    assertEquals(489_124, runRepo.findByRunId("run_abc").orElseThrow().score());

    // 2. Profile round-trip preserves EnumMaps, recent runs, and optimistic version
    PlayerProfile profile = new PlayerProfile("usr_1", "rick", "Digger Rick", "RICK-AA11");
    profile.recordRun(run);
    DynamoPlayerProfileRepository profileRepo =
        new DynamoPlayerProfileRepository(client, mapper, "digger-rick-main");
    profileRepo.save(profile);
    assertEquals(1L, profile.getVersion());

    ArgumentCaptor<TransactWriteItemsRequest> profTxCap =
        ArgumentCaptor.forClass(TransactWriteItemsRequest.class);
    verify(client, org.mockito.Mockito.times(2)).transactWriteItems(profTxCap.capture());
    var profPut = profTxCap.getValue().transactItems().get(0).put();
    assertEquals(
        "attribute_not_exists(PK) OR attribute_not_exists(version) OR version = :expected",
        profPut.conditionExpression());
    var profItem = profPut.item();
    assertEquals("1", profItem.get("version").n());

    when(client.getItem(any(GetItemRequest.class)))
        .thenReturn(GetItemResponse.builder().item(profItem).build());
    PlayerProfile decodedProfile = profileRepo.findByUserId("usr_1").orElseThrow();
    assertEquals(482, decodedProfile.getBestDepth());
    assertEquals(1, decodedProfile.getCauseCounts().get(CauseOfEnd.DYNAMITE));
    assertEquals(1L, decodedProfile.getVersion());

    // Subsequent save (version 1 -> 2) enforces exact version condition
    decodedProfile.setDisplayName("Digger Rick Jr.");
    profileRepo.save(decodedProfile);
    assertEquals(2L, decodedProfile.getVersion());
    verify(client, org.mockito.Mockito.times(3)).transactWriteItems(profTxCap.capture());
    var profPut2 = profTxCap.getValue().transactItems().get(0).put();
    assertEquals("version = :expected", profPut2.conditionExpression());
    assertEquals("1", profPut2.expressionAttributeValues().get(":expected").n());
    assertEquals("2", profPut2.item().get("version").n());

    // 3. Account + Friendship round-trips + conditional race rejection
    DynamoUserAccountRepository accountRepo =
        new DynamoUserAccountRepository(client, mapper, "digger-rick-main");
    UserAccount account =
        new UserAccount("usr_1", "rick", "rick", "Digger Rick", "{pbkdf2}hash", Instant.now());
    assertTrue(accountRepo.createIfAbsent(account));
    ArgumentCaptor<PutItemRequest> putCap = ArgumentCaptor.forClass(PutItemRequest.class);
    verify(client).putItem(putCap.capture());
    assertEquals("attribute_not_exists(PK)", putCap.getValue().conditionExpression());
    when(client.getItem(any(GetItemRequest.class)))
        .thenReturn(GetItemResponse.builder().item(putCap.getValue().item()).build());
    assertEquals("usr_1", accountRepo.findByUsername("rick").orElseThrow().userId());

    when(client.putItem(any(PutItemRequest.class)))
        .thenThrow(ConditionalCheckFailedException.builder().message("duplicate").build());
    assertFalse(accountRepo.createIfAbsent(account));

    DynamoFriendshipRepository friendRepo =
        new DynamoFriendshipRepository(client, mapper, "digger-rick-main");
    FriendshipRecord fr =
        new FriendshipRecord(
            "fr_1", "usr_1", "usr_2", FriendshipRecord.Status.PENDING, Instant.now(), Instant.now());
    assertTrue(friendRepo.createPendingIfAbsent(fr));
    assertTrue(fr.involves("usr_2"));

    TransactionCanceledException conditionalCancel =
        TransactionCanceledException.builder()
            .cancellationReasons(
                CancellationReason.builder().code("ConditionalCheckFailed").build())
            .build();
    when(client.transactWriteItems(any(TransactWriteItemsRequest.class)))
        .thenThrow(conditionalCancel);
    assertFalse(runRepo.createIfAbsent(run));
    assertFalse(runRepo.claimRun(run));
    assertFalse(friendRepo.createPendingIfAbsent(fr));
    ApiException conflictEx = assertThrows(ApiException.class, () -> profileRepo.save(decodedProfile));
    assertEquals("PROFILE_CONFLICT", conflictEx.getCode());
  }

  @Test
  void findRunsByUserEncodesAndDecodesPaginationCursor() throws Exception {
    DynamoDbClient client = mock(DynamoDbClient.class);
    DynamoRunRepository runRepo = new DynamoRunRepository(client, mapper, "digger-rick-main");

    RunRecord r1 =
        new RunRecord(
            "run_1",
            "usr_1",
            "Digger Rick",
            "rick",
            120,
            30.0,
            25,
            2,
            4000,
            5,
            false,
            0,
            0.0,
            0.0,
            30.0,
            StratumId.CLAY_MAINS,
            CauseOfEnd.DYNAMITE,
            "2026-12-15T05:00:00Z",
            "2026-12-15",
            Instant.now(),
            false);
    RunRecord r2 =
        new RunRecord(
            "run_2",
            "usr_1",
            "Digger Rick",
            "rick",
            220,
            48.0,
            40,
            3,
            8000,
            8,
            true,
            1,
            5.0,
            0.0,
            38.0,
            StratumId.CRYPTS,
            CauseOfEnd.ESCAPED,
            "2026-12-10T05:00:00Z",
            "2026-12-10",
            Instant.now(),
            false);

    Map<String, AttributeValue> item1 =
        Map.of(
            "PK", AttributeValue.builder().s("RUN#run_1").build(),
            "SK", AttributeValue.builder().s("META").build(),
            "GSI1PK", AttributeValue.builder().s("USER_RUNS#usr_1").build(),
            "GSI1SK", AttributeValue.builder().s("00000000000000004000#0000000120#run_1").build(),
            "payload", AttributeValue.builder().s(mapper.writeValueAsString(r1)).build());
    Map<String, AttributeValue> item2 =
        Map.of(
            "PK", AttributeValue.builder().s("RUN#run_2").build(),
            "SK", AttributeValue.builder().s("META").build(),
            "GSI1PK", AttributeValue.builder().s("USER_RUNS#usr_1").build(),
            "GSI1SK", AttributeValue.builder().s("00000000000000008000#0000000220#run_2").build(),
            "payload", AttributeValue.builder().s(mapper.writeValueAsString(r2)).build());
    Map<String, AttributeValue> lek =
        Map.of(
            "PK", item1.get("PK"),
            "SK", item1.get("SK"),
            "GSI1PK", item1.get("GSI1PK"),
            "GSI1SK", item1.get("GSI1SK"));

    when(client.query(any(QueryRequest.class)))
        .thenReturn(
            QueryResponse.builder().items(List.of(item1)).lastEvaluatedKey(lek).build(),
            QueryResponse.builder().items(List.of(item2)).build());

    RunHistoryPageResponse page1 = runRepo.findRunsByUser("usr_1", 1, null);
    assertEquals(1, page1.items().size());
    assertEquals("run_1", page1.items().get(0).runId());
    assertTrue(page1.hasMore());
    assertNotNull(page1.nextCursor());

    RunHistoryPageResponse page2 = runRepo.findRunsByUser("usr_1", 1, page1.nextCursor());
    assertEquals(1, page2.items().size());
    assertEquals("run_2", page2.items().get(0).runId());
    assertFalse(page2.hasMore());
    assertNull(page2.nextCursor());

    ArgumentCaptor<QueryRequest> queryCap = ArgumentCaptor.forClass(QueryRequest.class);
    verify(client, org.mockito.Mockito.times(2)).query(queryCap.capture());
    List<QueryRequest> queries = queryCap.getAllValues();
    assertEquals("GSI1", queries.get(0).indexName());
    assertEquals(1, queries.get(0).limit());
    assertFalse(queries.get(0).hasExclusiveStartKey());
    assertTrue(queries.get(1).hasExclusiveStartKey());
    assertEquals("RUN#run_1", queries.get(1).exclusiveStartKey().get("PK").s());
    assertEquals("USER_RUNS#usr_1", queries.get(1).exclusiveStartKey().get("GSI1PK").s());

    assertThrows(
        IllegalArgumentException.class, () -> runRepo.findRunsByUser("usr_1", 10, "not-base64!"));
  }
}
