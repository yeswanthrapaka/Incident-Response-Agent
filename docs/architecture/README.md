# MEMORY MATTERS System Architecture

## 1. Multi-Tenant Data & Memory Isolation
- Every domain table in `src/db/schema.ts` (incidents, services, dependencies, runbooks, investigations, recommendations, resolutions, postmortems, evaluations, memory operations, audit logs, integrations) carries a non-null `organization_id` foreign key.
- Every API route enforces `requireAuth` (verifying the Firebase ID token via `firebase-admin`) followed by `requireOrgContext(permission?)`, verifying active membership in the requested `x-organization-id` before any database read or write.
- Hindsight Cloud memory is strictly segregated per organization using deterministic bank IDs (`mm-org-<organizationId>`).

## 2. Multi-Agent Investigation Pipeline (`src/server/agents/orchestrator.ts`)
1. **TriageAgent**: Extracts verified technical facts, severity assessment, affected services, and generates a focused `hindsightSearchQuery`.
2. **HindsightMemoryAgent**: Executes real Hindsight Cloud `recallIncidentMemory()` against `mm-org-<organizationId>` and cross-references PostgreSQL runbooks and prior incidents.
3. **RootCauseAgent**: Produces calibrated hypotheses (`0.0–1.0`) with explicit `supportingEvidence` and `missingEvidence`.
4. **ResolutionAgent**: Generates prioritized, human-approvable remediation steps (`P0–P3`) with rollback plans and operational risks; avoids previously failed approaches recalled from Hindsight.
5. **PostmortemAgent**: Synthesizes blameless postmortems strictly from verified incident timelines, root causes, and resolution records.
6. **MemoryLearningAgent**: Executes real Hindsight Cloud `retainIncidentKnowledge()` upon incident resolution, postmortem approval, or runbook publication.

## 3. Real-Time Collaboration & Async Processing
- **Socket.IO** (`src/server/websocket/socketServer.ts`): Authenticates handshakes with Firebase ID tokens and isolates broadcasts to `org:<organizationId>` and `user:<userId>` rooms.
- **Redis Queue / In-Process Worker** (`src/server/services/redisQueue.ts`): Uses `ioredis` when `REDIS_URL` is configured, falling back gracefully to bounded in-process background task execution.
