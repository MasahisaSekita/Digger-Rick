package com.diggerrick.api.repository.aws;

import com.diggerrick.api.domain.FriendshipRecord;
import com.diggerrick.api.domain.PlayerProfile;
import com.diggerrick.api.domain.RunRecord;
import com.diggerrick.api.repository.FriendshipRepository;
import com.diggerrick.api.repository.PlayerProfileRepository;
import com.diggerrick.api.repository.RunRepository;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;
import software.amazon.awssdk.enhanced.dynamodb.DynamoDbEnhancedClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;

/**
 * AWS DynamoDB configuration & repository scaffold for Phase 3 deployment (`--spring.profiles.active=aws`).
 * Single-table key schema documented in apps/api/README.md (`PK` / `SK` + `GSI1PK` / `GSI1SK`):
 * - Profile:     PK=USER#<userId>         SK=PROFILE
 * - Handle idx:  PK=HANDLE#<lowerHandle>  SK=LOOKUP
 * - Friend code: PK=FCODE#<upperCode>     SK=LOOKUP
 * - Run record:  PK=RUN#<runId>           SK=META         (GSI1PK=LB#GLOBAL / LB#DAILY#<yyyy-MM-dd>)
 * - Friendship:  PK=USER#<userA>          SK=FRIEND#<userB>
 */
@Configuration
@Profile("aws")
public class DynamoDbConfig {

  @Bean
  DynamoDbClient dynamoDbClient(@Value("${digger.aws.region:us-east-1}") String region) {
    return DynamoDbClient.builder().region(Region.of(region)).build();
  }

  @Bean
  DynamoDbEnhancedClient dynamoDbEnhancedClient(DynamoDbClient client) {
    return DynamoDbEnhancedClient.builder().dynamoDbClient(client).build();
  }
}

@Repository
@Profile("aws")
class DynamoRunRepository implements RunRepository {
  private final DynamoDbEnhancedClient enhancedClient;
  private final String tableName;

  DynamoRunRepository(
      DynamoDbEnhancedClient enhancedClient,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.enhancedClient = enhancedClient;
    this.tableName = tableName;
  }

  @Override
  public void save(RunRecord run) {
    throw new UnsupportedOperationException("DynamoDB PutItem wired during Phase 3 Terraform table creation: " + tableName);
  }

  @Override
  public Optional<RunRecord> findByRunId(String runId) {
    return Optional.empty();
  }

  @Override
  public List<RunRecord> findTopGlobal(int limit) {
    return List.of();
  }

  @Override
  public List<RunRecord> findTopByDate(String dateTag, int limit) {
    return List.of();
  }

  @Override
  public List<RunRecord> findTopByUsers(Set<String> userIds, int limit) {
    return List.of();
  }
}

@Repository
@Profile("aws")
class DynamoPlayerProfileRepository implements PlayerProfileRepository {
  private final DynamoDbEnhancedClient enhancedClient;
  private final String tableName;

  DynamoPlayerProfileRepository(
      DynamoDbEnhancedClient enhancedClient,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.enhancedClient = enhancedClient;
    this.tableName = tableName;
  }

  @Override
  public Optional<PlayerProfile> findByUserId(String userId) {
    return Optional.empty();
  }

  @Override
  public Optional<PlayerProfile> findByHandle(String handle) {
    return Optional.empty();
  }

  @Override
  public Optional<PlayerProfile> findByFriendCode(String friendCode) {
    return Optional.empty();
  }

  @Override
  public PlayerProfile save(PlayerProfile profile) {
    throw new UnsupportedOperationException("DynamoDB PutItem wired during Phase 3 Terraform table creation: " + tableName);
  }
}

@Repository
@Profile("aws")
class DynamoFriendshipRepository implements FriendshipRepository {
  private final DynamoDbEnhancedClient enhancedClient;
  private final String tableName;

  DynamoFriendshipRepository(
      DynamoDbEnhancedClient enhancedClient,
      @Value("${digger.aws.table-name:digger-rick-main}") String tableName) {
    this.enhancedClient = enhancedClient;
    this.tableName = tableName;
  }

  @Override
  public FriendshipRecord save(FriendshipRecord record) {
    throw new UnsupportedOperationException("DynamoDB PutItem wired during Phase 3 Terraform table creation: " + tableName);
  }

  @Override
  public Optional<FriendshipRecord> findById(String friendshipId) {
    return Optional.empty();
  }

  @Override
  public Optional<FriendshipRecord> findBetweenUsers(String userA, String userB) {
    return Optional.empty();
  }

  @Override
  public List<FriendshipRecord> findAllForUser(String userId) {
    return List.of();
  }

  @Override
  public void deleteById(String friendshipId) {
    throw new UnsupportedOperationException("DynamoDB DeleteItem wired during Phase 3 Terraform table creation: " + tableName);
  }
}
