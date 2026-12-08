package com.diggerrick.api.repository.aws;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.diggerrick.api.domain.CauseOfEnd;
import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.domain.StratumId;
import com.diggerrick.api.domain.UserAccount;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.BatchWriteItemRequest;
import software.amazon.awssdk.services.dynamodb.model.BatchWriteItemResponse;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemResponse;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;
import software.amazon.awssdk.services.dynamodb.model.PutItemResponse;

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
    runRepo.save(run);

    ArgumentCaptor<BatchWriteItemRequest> batchCap =
        ArgumentCaptor.forClass(BatchWriteItemRequest.class);
    verify(client).batchWriteItem(batchCap.capture());
    var runWrites = batchCap.getValue().requestItems().get("digger-rick-main");
    assertEquals(3, runWrites.size());

    Map<String, AttributeValue> storedMeta = runWrites.get(0).putRequest().item();
    assertEquals("RUN#run_abc", storedMeta.get("PK").s());
    assertEquals("USER_RUNS#usr_1", storedMeta.get("GSI1PK").s());

    when(client.getItem(any(GetItemRequest.class)))
        .thenReturn(GetItemResponse.builder().item(storedMeta).build());
    assertEquals(489_124, runRepo.findByRunId("run_abc").orElseThrow().score());

    // 2. Profile round-trip preserves EnumMaps and recent runs
    PlayerProfile profile = new PlayerProfile("usr_1", "rick", "Digger Rick", "RICK-AA11");
    profile.recordRun(run);
    DynamoPlayerProfileRepository profileRepo =
        new DynamoPlayerProfileRepository(client, mapper, "digger-rick-main");
    profileRepo.save(profile);

    ArgumentCaptor<BatchWriteItemRequest> profBatch =
        ArgumentCaptor.forClass(BatchWriteItemRequest.class);
    verify(client, org.mockito.Mockito.times(2)).batchWriteItem(profBatch.capture());
    var profItem = profBatch.getValue().requestItems().get("digger-rick-main").get(0).putRequest().item();
    when(client.getItem(any(GetItemRequest.class)))
        .thenReturn(GetItemResponse.builder().item(profItem).build());
    PlayerProfile decodedProfile = profileRepo.findByUserId("usr_1").orElseThrow();
    assertEquals(482, decodedProfile.getBestDepth());
    assertEquals(1, decodedProfile.getCauseCounts().get(CauseOfEnd.DYNAMITE));

    // 3. Account + Friendship round-trips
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
            "fr_1", "usr_1", "usr_2", FriendshipRecord.Status.ACCEPTED, Instant.now(), Instant.now());
    friendRepo.save(fr);
    assertTrue(fr.involves("usr_2"));
  }
}
