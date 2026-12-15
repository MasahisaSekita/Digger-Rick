# Concurrency, Button-Mashing & Endpoint Spam Testing Guide

All interactive actions (frontend buttons/forms and backend REST endpoints) should be tested under **rapid repeated triggers** ("button mashing") and **parallel concurrent requests** so duplicate writes, race conditions, hidden errors, and quota spikes are caught before release.

---

## 1. Why Both Frontend & Backend Tests Are Required

- **Frontend (`apps/web`) — React state isn’t synchronous:**  
  Disabling a button with `disabled={busy}` does **not** prevent double-submission if a user double-clicks or mashes `Enter` within the same frame before React re-renders. Interactive submit handlers must use a synchronous `useRef` guard (or per-item in-flight tracking) in addition to `disabled` UI states, and must surface errors **inside** active modals rather than in behind-modal toasts.
- **Backend (`apps/api`) — API Gateway & Lambda are concurrent:**  
  Even with a locked frontend, scripts or multiple tabs can fire concurrent requests. Every mutating endpoint needs per-user/per-IP rate limiting, idempotency or duplicate rejection, and safe handling of interleaved read-modify-write operations.

---

## 2. Frontend Button-Mashing Checklist

Test each interactive flow by double-clicking rapidly, holding/mashing `Enter`, and triggering while slow/offline:

| Flow / Control | Component & Hook | Expected Behavior Under Mashing | Current Status |
| --- | --- | --- | --- |
| **Sign Up / Sign In** | `AccountBar.tsx` + `useSocialState.ts` (`authInFlightRef`) | Only 1 `POST /auth/*` request fires; inputs & close button disable; errors render inline inside modal. | Guarded (`submittingRef` + `authInFlightRef`) |
| **Save Profile** | `AccountBar.tsx` + `useSocialState.ts` (`profileInFlightRef`) | Only 1 `PUT /me/profile` request fires; unchanged fields close without API call; errors render inline inside modal. | Guarded (`submittingRef` + `profileInFlightRef`) |
| **Add / Accept / Decline / Remove Friend & Friend Stats** | `SocialPanel.tsx` + `useSocialState.ts` (`socialActionInFlightRef`) | Only 1 request per action; button disables immediately; no duplicate friend requests or unhandled UI errors. | Guarded (`socialActionInFlightRef` + `disabled={busy}`) |
| **Run Start & Run Submit** | `App.tsx` (`pendingRunStartRef`, `inFlightSubmitIds`) | Same `run.id` cannot submit twice concurrently; restart/dig-again keys don’t fire while typing in inputs/modals. | Guarded (`inFlightSubmitIds` + `isTextInputTarget`) |
| **Title / Pause / Game Over Hotkeys** | `App.tsx` (`onKeyDown` / `onKeyUp`) | Pressing `Enter` / `Space` / `R` rapidly starts/restarts at most one run; typing in inputs ignores game hotkeys. | Guarded (`!e.repeat` + `isTextInputTarget`) |

---

## 3. Backend Endpoint Concurrent Spam Checklist

Every endpoint in `DiggerRouterConfig.java` should be tested with **parallel bursts** (e.g. `ExecutorService` / `CompletableFuture.allOf` or parallel HTTP requests) covering both **same-user bursts** and **cross-user races**:

| Endpoint | Rate Limiter | Concurrency & Spam Test Scenarios |
| --- | --- | --- |
| `POST /auth/signup` | `checkAuth` (`20/min` per IP) | 1. Exceeding 20/min returns `429 RATE_LIMITED`.<br>2. Two simultaneous signups with the same username: exactly 1 succeeds (`201`), the other gets `409 USERNAME_TAKEN` (via conditional write). |
| `POST /auth/login` | `checkAuth` (`20/min` per IP) | 1. Rapid brute-force burst triggers `429 RATE_LIMITED`.<br>2. Wrong password maintains constant-time dummy hash verification. |
| `POST /runs/start` | `checkRun` (`30/min` per user/IP) | 1. Burst > 30/min returns `429`.<br>2. Duplicate `requestedRunId` returns `409 DUPLICATE_RUN`. |
| `POST /runs` | `checkRun` (`30/min` per user/IP) | 1. Burst > 30/min returns `429`.<br>2. Parallel submissions with identical `run.id` do not double-count profile `totalRuns` or leaderboard entries.<br>3. Verify `DynamoRunRepository.save` remains safe against concurrent identical `runId` races across Lambda instances. |
| `POST /me/claim-guest` | `checkRun` (`30/min` per user) | 1. Spamming claim on the same `runId` is **idempotent** (`totalRuns` increments only once).<br>2. Simultaneous claim by two different users allows at most one owner (`409 RUN_ALREADY_CLAIMED` for the loser). |
| `PUT /me/profile` | `checkProfile` (`20/min` per user) | 1. Burst > 20/min returns `429 RATE_LIMITED`.<br>2. Empty `{}` payload returns `400 VALIDATION_ERROR`.<br>3. No-op update skips redundant DB writes.<br>4. Concurrent `PUT /me/profile` + `POST /runs` does not overwrite run stats (`ProfileService` per-user lock; verify cross-container behavior on DynamoDB if scaled). |
| `POST /friends/requests` | `checkSocial` (`30/min` per user) | Concurrent duplicate invites between the same pair serialize cleanly (`1 × 201`, rest `409`); mutual invites auto-accept cleanly; bursts past `30/min` return `429`. |
| `POST /friends/requests/{id}/accept` & `/decline` | `checkSocial` (`30/min` per user) | Concurrent accept + decline (or double-accept) serialize cleanly and return consistent `200`/`404` without `500` errors; bursts past `30/min` return `429`. |
| `DELETE /friends/{friendUserId}` | `checkSocial` (`30/min` per user) | Double-delete returns predictable status (`204` then `404`) without corrupting `USER_FRIENDS#` index rows; bursts past `30/min` return `429`. |
| `GET /leaderboard`, `GET /me/stats`, `GET /friends`, `GET /friends/{id}/stats`, `GET /health` | API Gateway (`25 req/s`, burst `50`) | Read bursts stay within API Gateway throttle limits (`429` beyond burst) and never mutate state or leak unauthorized friend stats (`403`). |

*\*Note: All mutating endpoints now enforce `RateLimiterService` in-app alongside API Gateway’s stage throttling (`25 req/s`, burst `50`).*

---

## 4. How to Run Concurrent Tests Locally

- **Backend tests (`apps/api`):**
  ```powershell
  cd apps/api
  .\mvnw.cmd test
  ```
  *(Inside restricted Windows sandboxes where Maven file locks or Mockito self-attach pipes are blocked, run:)*
  ```powershell
  mvn -f apps/api/pom.xml -o "-Daether.syncContext.named.factory=rwlock-local" "-DargLine=-javaagent:$env:USERPROFILE/.m2/repository/net/bytebuddy/byte-buddy-agent/1.15.11/byte-buddy-agent-1.15.11.jar" test
  ```
- **When adding new integration tests in `DiggerApiIntegrationTest.java`:**
  Use `CountDownLatch` + `ExecutorService` (8–16 threads firing simultaneously) for any new endpoint or state transition so true parallel races are exercised—not just sequential `for` loops.
