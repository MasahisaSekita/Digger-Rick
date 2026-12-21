# Digger Rick API

Spring Boot 3.4 (**Java 21 + Maven**) REST API with dual-mode persistence and AWS Lambda support:

- **`local` profile (default):** In-memory persistence + salted PBKDF2-HMAC-SHA256 user accounts + HMAC-SHA256 Bearer tokens (`X-Dev-User` disabled by default via `digger.auth.allow-dev-headers: false`).
- **`aws` profile:** DynamoDB single-table persistence (`PK` / `SK` + `GSI1`) + built-in salted-password JWT auth + AWS Lambda HTTP API v2 entrypoint (`com.diggerrick.api.StreamLambdaHandler`).

## Endpoints
- `GET /health` — Service health, active profile, and version
- `POST /auth/signup` — Create account (`username`, optional `displayName`, non-empty `password`, `confirmPassword`) -> returns signed Bearer token
- `POST /auth/login` — Authenticate with `username` + `password` -> returns signed Bearer token
- `POST /runs/start` — Issue signed wall-clock `runToken` bound to `runId` (and authenticated player)
- `POST /runs` — Submit a completed run (authenticated or guest) with server plausibility + `runToken` checks (`422` on impossible runs)
- `GET /leaderboard?scope=global|daily|friends&dateTag=YYYY-MM-DD&limit=25` — Global, daily, and friend rankings
- `GET /me/stats` — Authenticated player lifetime stats, cause/zone breakdowns, and 12 recent runs
- `GET /me/runs?limit=20&cursor=...` — Paginated authenticated player run history (max 50 per page)
- `PUT /me/profile` — Update unique handle & display name
- `POST /me/claim-guest` — Claim `latestClaimableRun` idempotently onto an authenticated account
- `GET /friends` — List accepted friends, friend code (`RICK-XXXX`), and pending requests
- `POST /friends/requests` — Send friend request by friend code, `@handle`, or `userId`
- `POST /friends/requests/{requestId}/accept` — Accept incoming request
- `POST /friends/requests/{requestId}/decline` — Decline incoming or cancel outgoing request
- `DELETE /friends/{friendUserId}` — Remove an accepted friend
- `GET /friends/{friendUserId}/stats` — View accepted friend's full stats (`403` if not friends)

## Hardening & Reliability
- **Rate limiting:** Sliding-window limits in `RateLimiterService` (`20/min` auth & profile, `30/min` runs, guest claims, `/me/runs`, and social actions, `60/min` reads) returning `429 RATE_LIMITED` with `Retry-After` headers.
- **Payload & HTTP edge validation:** `64 KB` request body cap (`413 PAYLOAD_TOO_LARGE`), JSON `Content-Type` validation (`415 UNSUPPORTED_MEDIA_TYPE`), `dateTag`/`playedAt` anti-cheat bounds, and structured JSON errors (`404`, `405`, `503`, `504`) via `DiggerRouterConfig` and `GlobalApiExceptionHandler`.
- **Multi-Lambda DynamoDB safety:** Conditional `transactWriteItems` for new runs (`createIfAbsent`), guest claims (`claimRun`), and friend requests (`createPendingIfAbsent`), `PlayerProfile` `version` optimistic locking with conflict retries, and explicit AWS SDK timeouts (`8s` call / `3s` attempt, `DefaultRetryStrategy` `maxAttempts = 3`).

## Running Locally & Packaging for Lambda

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
cd apps/api
.\mvnw.cmd package        # Runs 26 tests (Surefire auto-attaches byte-buddy-agent) + produces target/digger-rick-api-lambda.zip
.\mvnw.cmd spring-boot:run
```

## Concurrency & Spam Testing

See [docs/CONCURRENCY_AND_SPAM_TESTING.md](../../docs/CONCURRENCY_AND_SPAM_TESTING.md) for the full frontend button-mashing and backend concurrent endpoint testing checklist.
