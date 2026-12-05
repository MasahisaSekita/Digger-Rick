# Digger Rick — Solo Grave-Digger Endless Runner

A 2D noir / dark-comedy endless digger web game backed by a serverless AWS architecture (Free Tier / $0 budget safe).

## Monorepo Structure

```text
Digger-Rick/
├── apps/
│   ├── web/          # Phase 1: React + TypeScript + HTML5 Canvas game (S3 + CloudFront)
│   └── api/          # Phase 2: Spring Boot (Java) REST API (tentatively replacing .NET) on AWS Lambda / HTTP API
└── infra/            # Phase 3: Modular Terraform (Budgets, S3/CloudFront, API GW/Backend, DynamoDB/Cognito)
```

## Build Phases

1. **Phase 1 — Playable Prototype (`apps/web`)**: Core Canvas digging/runner loop, procedural underground strata, gangster spotlight/cave-in pressure, escape checkpoints into endless mode, and `localStorage` guest stats.
2. **Phase 2 — Backend & Data (`apps/api`)**: Likely switching from ASP.NET Core (.NET) to a **Spring Boot (Java)** REST API with DynamoDB + Cognito (or Supabase) integration, plausibility-checked run submissions, and guest-to-account claiming (reserving `.NET` for a future Godot-powered game project).
3. **Phase 3 — Terraform & AWS Deploy (`infra/`)**: `$1` AWS Budget alert guardrail, static hosting, serverless Lambda + API Gateway, DynamoDB + Cognito.

## Running Phase 1 Locally

```bash
cd apps/web
npm install
npm run dev
```

## Design & Balance Notes

See [DESIGN_NOTES.md](./DESIGN_NOTES.md) for the two-phase pacing and balance philosophy ("Hot Streak" vs. strategic flare survival).
