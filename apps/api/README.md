# Digger Rick API (Phase 2)

Planned **Spring Boot (Java)** REST API hosted on AWS (Lambda + API Gateway HTTP API, or similar lightweight serverless setup).

> **Stack Note:** Previously scoped for ASP.NET Core (`.NET`), likely switching to Spring Boot for the backend since a future **Godot-powered (.NET)** game is planned later.

## Planned Endpoints
- `GET /health` — Health & version check
- `POST /runs` — Submit a completed run with server-side plausibility validation
- `GET /leaderboard` — Global & daily top runs
- `GET /me/stats` — Authenticated player stats & run history
- `POST /me/claim-guest` — Claim latest local guest run on signup/login
