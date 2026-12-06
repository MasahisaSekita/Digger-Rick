# Digger Rick API (Phase 2)

Spring Boot 3.4 (**Java 21 + Maven**) REST API designed for dual-mode development:
- **`local` profile (default):** In-memory persistence + `X-Dev-User` / `Bearer dev:<userId>` dev auth headers so frontend integration runs locally with zero AWS credentials.
- **`aws` profile:** Cognito JWT OAuth2 Resource Server + AWS DynamoDB client configuration ready for Phase 3 Terraform deployment.

## Endpoints
- `GET /health` — Service health, active profile, and version
- `POST /runs` — Submit a completed run (authenticated or guest) with server-side plausibility validation (`422` on impossible runs)
- `GET /leaderboard?scope=global|daily|friends&dateTag=YYYY-MM-DD&limit=25` — Global, daily, and friend-filtered rankings
- `GET /me/stats` — Authenticated player lifetime stats, cause/zone breakdowns, and recent runs
- `PUT /me/profile` — Update unique handle & display name
- `POST /me/claim-guest` — Claim `latestClaimableRun` idempotently onto an authenticated account
- `GET /friends` — List accepted friends (with best depth/score/streaks), friend code (`RICK-XXXX`), and pending requests
- `POST /friends/requests` — Send friend request by friend code, `@handle`, or `userId` (auto-accepts mutual invites)
- `POST /friends/requests/{requestId}/accept` — Accept incoming friend request
- `POST /friends/requests/{requestId}/decline` — Decline incoming or cancel outgoing request
- `DELETE /friends/{friendUserId}` — Remove an accepted friend
- `GET /friends/{friendUserId}/stats` — View accepted friend's full stats (`403` if not friends)

## Running Locally

```powershell
cd apps/api
mvn test
mvn spring-boot:run
```

Quick dev check with `X-Dev-User`:

```powershell
curl http://localhost:8080/health
curl -H "X-Dev-User: rick" http://localhost:8080/me/stats
```
