# Groq AI & Hindsight Cloud Integration Guide

## Groq AI Engine (`src/server/groq/groqClient.ts`)
- **SDK**: `groq-sdk` executed exclusively on the Express backend (`GROQ_API_KEY` never reaches the browser).
- **Default Model**: `openai/gpt-oss-120b` (configurable per-organization in Settings via `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, or `llama-3.3-70b-versatile`).
- **Reliability**: Uses strict `response_format: { type: 'json_schema', strict: true }` validated immediately against Zod schemas (`triageOutputSchema`, `rcaOutputSchema`, `resolutionAgentOutputSchema`, `postmortemOutputSchema`), with bounded exponential backoff retries and `AbortSignal.timeout`.

## Hindsight Cloud (`src/server/hindsight/hindsightService.ts`)
- **SDK**: `@vectorize-io/hindsight-client` (`HindsightClient`).
- **Bank Provisioning**: Each organization is assigned `mm-org-<organizationId>` initialized with `enableObservations`, `enableTextSearch`, `enableTemporalRetrieval`, `enableGraphRetrieval`, and `enableReranking`.
- **Audit Trail**: Every `RECALL` and `RETAIN` attempt—whether `SUCCESS`, `FAILED`, or `CONFIGURATION_REQUIRED`—writes an audit entry in `memory_operations` with latency and payload metadata. Failed operations can be retried from the Hindsight Memory Console.
- **No Simulation Policy**: When `GROQ_API_KEY` or `HINDSIGHT_API_KEY` are unset, endpoints return an explicit `CONFIGURATION_REQUIRED` status rather than fabricated results.
