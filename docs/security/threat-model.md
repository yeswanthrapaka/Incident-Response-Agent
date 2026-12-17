# Security & Threat Model

1. **Identity & Token Verification**: Firebase ID tokens are verified server-side on every authenticated HTTP request (`verifyIdToken`) and Socket.IO handshake. Unverified tokens are rejected with `401 Unauthorized`.
2. **Tenant Isolation & RBAC**: `requireOrgContext(permission?)` enforces organization membership and permission checks across 6 roles (`ORGANIZATION_ADMIN`, `SRE_LEAD`, `INCIDENT_COMMANDER`, `DEVOPS_ENGINEER`, `DEVELOPER`, `VIEWER`).
3. **Secret Hygiene**: `GROQ_API_KEY`, `HINDSIGHT_API_KEY`, `SQL_PASSWORD`, and webhook secrets exist solely in server environment variables. No secrets are committed or exposed in `/api/*` responses.
4. **Input Validation & Parameterization**: All request bodies are parsed through Zod schemas (`src/shared/schemas.ts`), and all PostgreSQL queries use Drizzle ORM parameterized statements.
5. **Network & SSRF Safeguards**: Outbound integration endpoint verification rejects private/loopback hosts (`localhost`, `127.0.0.1`, `169.254.169.254`, `0.0.0.0`) and enforces `https:` / `http:` with a 5-second timeout.
6. **Human-in-the-Loop Governance**: AI remediation recommendations require explicit human approval (`PENDING` -> `APPROVED` / `REJECTED` -> `COMPLETED`); no automated production command execution exists.
7. **HTTP Hardening**: `helmet`, `cors`, and `express-rate-limit` protect API routes, while immutable `audit_logs` record sensitive mutations.
