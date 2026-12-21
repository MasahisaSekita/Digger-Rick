# Digger Rick — Endless Noir Grave-Digger Runner

**Live Playable Demo:** [https://digger-rick.vercel.app](https://digger-rick.vercel.app)

A 2D noir / dark-comedy endless digger web game built with **React + TypeScript + HTML5 Canvas + Web Audio**, backed by a serverless **Java 21 + Spring Boot 3.4** REST API on **AWS Lambda (SnapStart) + API Gateway HTTP API + DynamoDB**, provisioned with modular **Terraform** (`$0` / Free-Tier safe with a `$1` AWS Budgets guardrail).

![Digger Rick Gameplay Preview](docs/gameplay-preview.png)

---

## Architecture

```text
+--------------------------+       HTTPS / CORS        +---------------------------------------+
|   React + Vite Client    | ------------------------> |    AWS API Gateway HTTP API v2 ($default)
|  (Vercel / S3+CloudFront)|                           |   Edge Throttling (25 req/s, 50 burst)
+--------------------------+                           +-------------------+-------------------+
                                                                           |
                                                                           v AWS_PROXY (alias: live)
+--------------------------+   rate(5 days) GET /health +---------------------------------------+
|  Amazon EventBridge      | -------------------------> |   AWS Lambda (Java 21 + SnapStart)    |
|  (SnapStart Keep-Warm)   |                            |   Spring Boot 3.4 Web + Security      |
+--------------------------+                            +-------------------+-------------------+
                                                                            |
                                                                            v Single-Table SDK v2
                                                        +---------------------------------------+
                                                        |   Amazon DynamoDB (5 RCU / 5 WCU)     |
                                                        |   PK / SK + GSI1 (zero table scans)   |
                                                        +---------------------------------------+
```

*(Terraform also provisions an AWS Budgets `$1/mo` spend guardrail and optionally S3 + CloudFront OAC hosting via `enable_cloudfront_frontend`.)*

---

## Key Features & Engineering Highlights

- **Frontend (`apps/web`):**
  - Custom 60 FPS Canvas runner engine, procedural multi-biome underground generator (`generator.ts`) with guaranteed navigable paths, biome-exclusive deep monsters (`Digworms`, `Clockwork Spiders`, `Bile Spiders`, `Lizard Security`), dynamic spotlight/cave-in pressure, escape hatches into endless mode, and animated status portraits + death illustrations.
  - Procedural Web Audio soundtrack & reactive SFX with persistent **Master** slider + **Music / SFX** mix controls (`localStorage`).
  - Guest-first local persistence, seamless auto-save of guest runs upon Sign In/Up, cursor-paginated run history across all dates (`Load Older Runs`), and visual distinction on leaderboards between registered accounts and guest runs.
  - Mobile-friendly touch controls & responsive layout alongside desktop **Keyboard Only** and **Mouse + Keys** modes (`~226 kB` gzipped production bundle).
- **Backend API (`apps/api`):**
  - **Salted password auth & stateless sessions:** PBKDF2-HMAC-SHA256 (`Pbkdf2PasswordEncoder`) with per-user random salts, timing-safe login verification, and HS256 signed Bearer tokens (`BearerTokenService`).
  - **Server anti-cheat (`RunPlausibilityValidator`):** Signed `POST /runs/start` wall-clock `runToken` bound to `runId` and player identity, `dateTag`/`playedAt` bounds, plus depth/duration limits on score, descent speed, obstacles cleared, coffins smashed, and sub-timers.
  - **Hardened DynamoDB & HTTP endpoints:** Conditional `transactWriteItems` writes + `PlayerProfile` `version` optimistic locking across Lambda instances, per-route rate limits (`20/min` auth/profile, `30/min` runs/social/history, `60/min` reads with `Retry-After`), `64 KB` body caps (`413`/`415`), and explicit DynamoDB timeouts (`8s` call / `3s` attempt -> `503`/`504` JSON).
  - **Single-table DynamoDB (`DynamoDbConfig`):** Global, Daily, and Friends leaderboards, paginated player run history (`GET /me/runs`), friend invites/codes (`RICK-XXXX`), player stats, and accounts served via direct `GetItem`/`Query` patterns (with an in-memory `local` profile for zero-AWS dev).
- **Infrastructure (`infra/`):**
  - Modular Terraform (`budgets`, `data`, `backend`, `frontend`) with Java 21 Lambda **SnapStart**, **EventBridge 5-day keep-warm**, API Gateway **edge throttling**, and `$1/mo` budget alerts.

---

## Monorepo Structure

```text
Digger-Rick/
├── .github/workflows/ci.yml   # CI for apps/web, apps/api, and infra/
├── apps/
│   ├── web/                   # React + TypeScript + HTML5 Canvas game
│   └── api/                   # Java 21 + Spring Boot 3.4 API & Lambda handler
├── docs/                      # Screenshots, media & concurrency/spam testing guide
├── infra/                     # Modular Terraform (Budgets, DynamoDB, Lambda+APIGW, S3/CloudFront)
└── DESIGN_NOTES.md            # Pacing, balance, monsters, and roadmap notes
```

---

## Running Locally

### Frontend (`http://localhost:5173`)
```bash
cd apps/web
npm install
npm run dev
```

### Backend API (`http://localhost:8080`, `local` in-memory profile)
```bash
cd apps/api
./mvnw spring-boot:run
```
*(On Windows PowerShell, set `$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'` and run `.\mvnw.cmd spring-boot:run`.)*

---

## Running Tests & Verification

### Frontend (`apps/web`)
```bash
cd apps/web
npm test
npm run typecheck
npm run build
```

### Backend API (`apps/api`)
```bash
cd apps/api
./mvnw test
./mvnw package   # Builds target/digger-rick-api-lambda.zip
```

### Infrastructure (`infra/`)
```bash
cd infra
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
```

---

## Design Notes
See [DESIGN_NOTES.md](./DESIGN_NOTES.md) for pacing, hazard balance, and mechanic design notes.

---

## License & Copyright

Copyright © 2026 Masahisa Sekita. **All Rights Reserved.**

This repository is publicly viewable for portfolio and demonstration purposes only. You may not copy, modify, redistribute, host, or use any part of this codebase, artwork, audio, or game assets without explicit written permission from the author.
