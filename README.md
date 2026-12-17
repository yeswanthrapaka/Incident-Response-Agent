# MEMORY MATTERS

**Every Incident Teaches. Every Resolution Makes Us Smarter.**

MEMORY MATTERS is an enterprise AI Incident Intelligence, Investigation & Response SaaS platform powered by multi-agent Groq reasoning (`openai/gpt-oss-120b`), persistent organizational memory via **Hindsight Cloud** (`@vectorize-io/hindsight-client`), **PostgreSQL** transactional persistence, **Firebase Authentication** with 6-role RBAC, and real-time **Socket.IO** collaboration.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI primitives, Lucide React, Recharts, React Router, TanStack Query, React Hook Form + Zod, jsPDF, Socket.IO client.
- **Backend**: Node.js, TypeScript, Express.js (`server.ts` on port `3000`), Socket.IO, Zod validation, `helmet`, `cors`, `express-rate-limit`, OpenTelemetry-compatible JSON structured logging, Redis (`ioredis`) background job queue with in-process fallback.
- **Database**: Cloud SQL **PostgreSQL** managed via **Drizzle ORM** (`src/db/schema.ts`, `src/db/drizzle.config.ts`) — *Note: Drizzle ORM + `pg` is used in place of Prisma to adhere strictly to the AI Studio Cloud SQL provisioning runtime*.
- **Authentication**: Firebase Authentication (`firebase-applet-config.json` + `firebase-admin` server ID token verification) with Email/Password, Google OAuth, Email Verification, Password Reset, and server-enforced 6-role RBAC (`ORGANIZATION_ADMIN`, `SRE_LEAD`, `INCIDENT_COMMANDER`, `DEVOPS_ENGINEER`, `DEVELOPER`, `VIEWER`).
- **AI & Long-Term Memory**:
  - **Groq API** (`groq-sdk`): 6 coordinated agents (`TriageAgent`, `HindsightMemoryAgent`, `RootCauseAgent`, `ResolutionAgent`, `PostmortemAgent`, `MemoryLearningAgent`) orchestrated via `src/server/agents/orchestrator.ts`.
  - **Hindsight Cloud** (`@vectorize-io/hindsight-client`): Real `retain`, `recall`, and `createBank` operations using per-organization isolated bank IDs (`mm-org-<organizationId>`), audited in PostgreSQL (`memory_operations`).

## Required Environment Variables

Configure these via Secrets / `.env` (never commit secrets):

| Variable | Required | Purpose |
| --- | --- | --- |
| `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` | Yes | Cloud SQL PostgreSQL connection parameters |
| `GROQ_API_KEY` | Required for AI agents | Enables Groq multi-agent investigation & postmortem generation |
| `GROQ_MODEL` | Optional | Defaults to `openai/gpt-oss-120b` |
| `HINDSIGHT_API_KEY` | Required for Memory | Enables real Hindsight Cloud Retain & Recall |
| `HINDSIGHT_API_URL` | Optional | Defaults to `https://api.hindsight.vectorize.io` |
| `REDIS_URL` | Optional | Enables Redis-backed background queue (falls back in-process when unset) |

When `GROQ_API_KEY`, `HINDSIGHT_API_KEY`, or `REDIS_URL` are unset, the platform reports `CONFIGURATION_REQUIRED` honestly without simulating responses.

## Local & Container Execution

```bash
# Development server (Express + Vite on port 3000)
npm run dev

# Unit tests (node:test via tsx)
npm test

# Typecheck & Production build
npm run lint
npm run build

# Full Docker Compose stack (PostgreSQL 16 + Redis 7 + API + Web)
docker compose up --build
```
