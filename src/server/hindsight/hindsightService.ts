import { HindsightClient, HindsightError } from '@vectorize-io/hindsight-client';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { memoryOperations } from '../../db/schema.ts';
import { envConfig } from '../config/env.ts';
import { logStructured } from '../observability/logger.ts';
import { emitOrgEvent } from '../websocket/socketServer.ts';

export interface RecalledMemoryItem {
  id: string;
  text: string;
  type: string;
  context: string | null;
  occurredStart: string | null;
  entities: string[];
  score: number | null;
}

export interface HindsightRecallOutcome {
  operationRecordId: string;
  status: 'SUCCESS' | 'FAILED' | 'CONFIGURATION_REQUIRED';
  bankId: string;
  results: RecalledMemoryItem[];
  latencyMs: number;
  errorMessage?: string;
}

export interface HindsightRetainOutcome {
  operationRecordId: string;
  status: 'SUCCESS' | 'FAILED' | 'CONFIGURATION_REQUIRED';
  bankId: string;
  externalOperationId: string;
  itemsCount: number;
  latencyMs: number;
  errorMessage?: string;
}

export function isHindsightConfigured(): boolean {
  return Boolean(envConfig.hindsightApiKey.trim() && envConfig.hindsightApiUrl.trim());
}

function createHindsightClient(): HindsightClient | null {
  if (!isHindsightConfigured()) {
    return null;
  }
  return new HindsightClient({
    baseUrl: envConfig.hindsightApiUrl,
    apiKey: envConfig.hindsightApiKey,
    userAgent: 'memory-matters-platform/1.0.0',
    maxAttempts: 3,
  });
}

export function deriveOrganizationBankId(organizationId: string): string {
  return `mm-org-${organizationId}`;
}

export async function checkHindsightHealth(): Promise<{
  status: 'CONNECTED' | 'CONFIGURATION_REQUIRED' | 'ERROR';
  baseUrl: string;
  apiVersion?: string;
  detail: string;
}> {
  if (!isHindsightConfigured()) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      baseUrl: envConfig.hindsightApiUrl,
      detail: 'HINDSIGHT_API_KEY is not configured. Set HINDSIGHT_API_KEY and HINDSIGHT_API_URL in server secrets.',
    };
  }

  const client = createHindsightClient();
  if (!client) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      baseUrl: envConfig.hindsightApiUrl,
      detail: 'Hindsight client could not be initialized.',
    };
  }

  try {
    const version = await client.getVersion({ signal: AbortSignal.timeout(8000) });
    return {
      status: 'CONNECTED',
      baseUrl: envConfig.hindsightApiUrl,
      apiVersion: version.api_version,
      detail: `Connected to Hindsight Cloud API v${version.api_version}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Hindsight Cloud';
    return {
      status: 'ERROR',
      baseUrl: envConfig.hindsightApiUrl,
      detail: message,
    };
  }
}

export async function ensureOrganizationBank(
  bankId: string,
  organizationName: string,
): Promise<void> {
  const client = createHindsightClient();
  if (!client) return;

  try {
    await client.createBank(bankId, {
      name: `${organizationName} Incident Memory`,
      retainMission:
        'Extract structured production incident symptoms, affected services, verified root causes, successful resolution steps, failed troubleshooting attempts, and preventive runbook learnings.',
      reflectMission:
        'Synthesize prior incident root causes, verified fixes, and failed approaches for engineering teams investigating active incidents.',
      enableObservations: true,
      enableTextSearch: true,
      enableTemporalRetrieval: true,
      enableGraphRetrieval: true,
      enableReranking: true,
    });
  } catch (err) {
    logStructured('warn', 'hindsight.ensure_bank_warning', {
      bankId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function recallIncidentMemory(params: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId?: string | null;
  query: string;
  budget?: 'low' | 'mid' | 'high';
  tags?: string[];
  triggeredByUserId?: string | null;
}): Promise<HindsightRecallOutcome> {
  const startedAt = Date.now();
  const client = createHindsightClient();

  if (!client) {
    const latencyMs = Date.now() - startedAt;
    const errorMessage =
      'HINDSIGHT_API_KEY is missing. Hindsight Recall requires live Hindsight Cloud credentials.';
    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RECALL',
        bankId: params.bankId,
        queryOrDocumentId: params.query.slice(0, 500),
        status: 'CONFIGURATION_REQUIRED',
        requestPayload: { query: params.query, budget: params.budget || 'mid', tags: params.tags || [] },
        responsePayload: {},
        resultsCount: 0,
        errorMessage,
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'CONFIGURATION_REQUIRED',
      bankId: params.bankId,
      results: [],
      latencyMs,
      errorMessage,
    };
  }

  try {
    await ensureOrganizationBank(params.bankId, params.organizationName);
    const response = await client.recall(params.bankId, params.query, {
      budget: params.budget || 'mid',
      maxTokens: 4096,
      includeEntities: true,
      tags: params.tags && params.tags.length > 0 ? params.tags : undefined,
      tagsMatch: params.tags && params.tags.length > 0 ? 'any' : undefined,
      signal: AbortSignal.timeout(20000),
    });

    const latencyMs = Date.now() - startedAt;
    const rawResults = response.results ?? [];
    const results: RecalledMemoryItem[] = rawResults.map((item) => ({
      id: item.id,
      text: item.text,
      type: item.type || 'experience',
      context: item.context ?? null,
      occurredStart: item.occurred_start ?? null,
      entities: Array.isArray(item.entities) ? item.entities : [],
      score:
        typeof (item as unknown as { score?: number }).score === 'number'
          ? (item as unknown as { score: number }).score
          : null,
    }));

    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RECALL',
        bankId: params.bankId,
        queryOrDocumentId: params.query.slice(0, 500),
        status: 'SUCCESS',
        requestPayload: { query: params.query, budget: params.budget || 'mid', tags: params.tags || [] },
        responsePayload: { resultsCount: results.length, results: results.slice(0, 15) },
        resultsCount: results.length,
        errorMessage: '',
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'SUCCESS',
      bankId: params.bankId,
      results,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errorMessage =
      err instanceof HindsightError
        ? `Hindsight API error (${err.statusCode ?? 'unknown'}): ${err.message}`
        : err instanceof Error
          ? err.message
          : 'Unknown Hindsight Recall failure';

    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RECALL',
        bankId: params.bankId,
        queryOrDocumentId: params.query.slice(0, 500),
        status: 'FAILED',
        requestPayload: { query: params.query, budget: params.budget || 'mid' },
        responsePayload: {},
        resultsCount: 0,
        errorMessage,
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'FAILED',
      bankId: params.bankId,
      results: [],
      latencyMs,
      errorMessage,
    };
  }
}

export async function retainIncidentKnowledge(params: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId?: string | null;
  documentId: string;
  content: string;
  context: string;
  tags?: string[];
  metadata?: Record<string, string>;
  triggeredByUserId?: string | null;
}): Promise<HindsightRetainOutcome> {
  const startedAt = Date.now();
  const client = createHindsightClient();

  if (!client) {
    const latencyMs = Date.now() - startedAt;
    const errorMessage =
      'HINDSIGHT_API_KEY is missing. Hindsight Retain requires live Hindsight Cloud credentials.';
    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RETAIN',
        bankId: params.bankId,
        queryOrDocumentId: params.documentId,
        status: 'CONFIGURATION_REQUIRED',
        requestPayload: {
          documentId: params.documentId,
          context: params.context,
          tags: params.tags || [],
          contentPreview: params.content.slice(0, 1200),
        },
        responsePayload: {},
        resultsCount: 0,
        errorMessage,
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'CONFIGURATION_REQUIRED',
      bankId: params.bankId,
      externalOperationId: '',
      itemsCount: 0,
      latencyMs,
      errorMessage,
    };
  }

  try {
    await ensureOrganizationBank(params.bankId, params.organizationName);
    const response = await client.retain(params.bankId, params.content, {
      documentId: params.documentId,
      context: params.context,
      timestamp: new Date(),
      tags: params.tags,
      metadata: {
        organization_id: params.organizationId,
        ...(params.incidentId ? { incident_id: params.incidentId } : {}),
        ...(params.metadata || {}),
      },
      updateMode: 'replace',
      signal: AbortSignal.timeout(25000),
    });

    const latencyMs = Date.now() - startedAt;
    if (!response.success) {
      throw new Error('Hindsight retain returned success=false');
    }

    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RETAIN',
        bankId: params.bankId,
        queryOrDocumentId: params.documentId,
        status: 'SUCCESS',
        requestPayload: {
          documentId: params.documentId,
          context: params.context,
          tags: params.tags || [],
          contentPreview: params.content.slice(0, 1200),
        },
        responsePayload: response as unknown as Record<string, unknown>,
        externalOperationId: response.operation_id || params.documentId,
        resultsCount: response.items_count ?? 1,
        errorMessage: '',
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'SUCCESS',
      bankId: params.bankId,
      externalOperationId: response.operation_id || params.documentId,
      itemsCount: response.items_count ?? 1,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errorMessage =
      err instanceof HindsightError
        ? `Hindsight API error (${err.statusCode ?? 'unknown'}): ${err.message}`
        : err instanceof Error
          ? err.message
          : 'Unknown Hindsight Retain failure';

    const [op] = await db
      .insert(memoryOperations)
      .values({
        organizationId: params.organizationId,
        incidentId: params.incidentId ?? null,
        operationType: 'RETAIN',
        bankId: params.bankId,
        queryOrDocumentId: params.documentId,
        status: 'FAILED',
        requestPayload: {
          documentId: params.documentId,
          context: params.context,
          contentPreview: params.content.slice(0, 1200),
        },
        responsePayload: {},
        resultsCount: 0,
        errorMessage,
        latencyMs,
        triggeredByUserId: params.triggeredByUserId ?? null,
      })
      .returning();

    emitOrgEvent(params.organizationId, 'memory:operation', op);
    return {
      operationRecordId: op.id,
      status: 'FAILED',
      bankId: params.bankId,
      externalOperationId: '',
      itemsCount: 0,
      latencyMs,
      errorMessage,
    };
  }
}

export async function listRemoteBankMemories(bankId: string, limit = 25, q?: string) {
  const client = createHindsightClient();
  if (!client) {
    return { configured: false as const, items: [], total: 0 };
  }
  const resp = await client.listMemories(bankId, { limit, q: q || undefined });
  return { configured: true as const, items: resp.items ?? [], total: resp.total ?? 0 };
}

export async function getMemoryOperationsHistory(organizationId: string, limit = 50) {
  return db
    .select()
    .from(memoryOperations)
    .where(eq(memoryOperations.organizationId, organizationId))
    .orderBy(desc(memoryOperations.createdAt))
    .limit(limit);
}

export async function retryFailedMemoryOperation(params: {
  operationId: string;
  organizationId: string;
  organizationName: string;
  userId: string;
}) {
  const [existing] = await db
    .select()
    .from(memoryOperations)
    .where(
      and(
        eq(memoryOperations.id, params.operationId),
        eq(memoryOperations.organizationId, params.organizationId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Memory operation not found');
  }

  const reqPayload = existing.requestPayload as Record<string, unknown>;
  if (existing.operationType === 'RECALL') {
    return recallIncidentMemory({
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      bankId: existing.bankId,
      incidentId: existing.incidentId,
      query: String(reqPayload['query'] || existing.queryOrDocumentId),
      budget: (reqPayload['budget'] as 'low' | 'mid' | 'high') || 'mid',
      tags: Array.isArray(reqPayload['tags']) ? (reqPayload['tags'] as string[]) : undefined,
      triggeredByUserId: params.userId,
    });
  }

  return retainIncidentKnowledge({
    organizationId: params.organizationId,
    organizationName: params.organizationName,
    bankId: existing.bankId,
    incidentId: existing.incidentId,
    documentId: existing.queryOrDocumentId,
    content: String(reqPayload['contentPreview'] || existing.queryOrDocumentId),
    context: String(reqPayload['context'] || 'Retry memory retention'),
    tags: Array.isArray(reqPayload['tags']) ? (reqPayload['tags'] as string[]) : undefined,
    triggeredByUserId: params.userId,
  });
}
