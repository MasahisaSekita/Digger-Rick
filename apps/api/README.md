# Digger Rick API (Phase 2)

Planned ASP.NET Core (.NET) REST API hosted serverlessly on AWS Lambda + API Gateway (HTTP API).

## Planned Endpoints
- `GET /health` — Health & version check
- `POST /runs` — Submit a completed run with server-side plausibility validation
- `GET /leaderboard` — Global & daily top runs
- `GET /me/stats` — Authenticated player stats & run history
- `POST /me/claim-guest` — Claim latest local guest run on signup/login
