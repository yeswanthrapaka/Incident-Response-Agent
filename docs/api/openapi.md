# MEMORY MATTERS API Reference (v1)

Live OpenAPI 3.1 JSON specification is served at `GET /api/v1/openapi.json`.

## Authentication & Tenant Headers
- `Authorization: Bearer <firebase_id_token>` (required for all `/api/v1/*` routes except inbound webhooks)
- `x-organization-id: <organization_uuid>` (required for all tenant-scoped routes)

## Primary Endpoint Groups
- **Auth & Orgs**: `GET /api/v1/auth/me`, `PATCH /api/v1/users/me/preferences`, `POST /api/v1/organizations`, `PATCH /api/v1/organizations/current`, `GET/POST/DELETE /api/v1/teams`, `GET /api/v1/members`, `POST /api/v1/members/invite`, `PATCH /api/v1/members/:id/role`
- **Incidents**: `GET/POST /api/v1/incidents`, `GET/PATCH /api/v1/incidents/:id`, `POST /api/v1/incidents/:id/transition`, `POST /api/v1/incidents/:id/comments`
- **AI & Memory**: `POST /api/v1/investigations/incidents/:incidentId/run`, `GET /api/v1/investigations`, `POST /api/v1/recommendations/:id/decision`, `GET /api/v1/resolutions`, `POST /api/v1/resolutions/incidents/:incidentId`, `GET /api/v1/memory`, `POST /api/v1/memory/recall`, `POST /api/v1/memory/retain`, `POST /api/v1/memory/operations/:id/retry`, `GET /api/v1/evaluations`, `POST /api/v1/evaluations/incidents/:incidentId/run`
- **Services, Runbooks, Postmortems**: `GET/POST /api/v1/services`, `POST /api/v1/services/dependencies`, `DELETE /api/v1/services/dependencies/:id`, `GET/POST /api/v1/runbooks`, `POST /api/v1/runbooks/:id/execute`, `GET /api/v1/postmortems`, `POST /api/v1/postmortems/incident/:incidentId/generate`, `PATCH /api/v1/postmortems/:id`
- **Analytics, Notifications & Governance**: `GET /api/v1/analytics/overview`, `GET /api/v1/search`, `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all`, `GET/PUT /api/v1/integrations`, `POST /api/v1/integrations/:id/verify`, `POST /api/v1/webhooks/:provider/:organizationId`, `GET /api/v1/audit-logs`, `GET /api/v1/system/health`
