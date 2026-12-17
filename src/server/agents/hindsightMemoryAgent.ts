import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { runbooks } from '../../db/schema.ts';
import { recallIncidentMemory, type HindsightRecallOutcome } from '../hindsight/hindsightService.ts';

export interface HindsightMemoryAgentOutput {
  recallOutcome: HindsightRecallOutcome;
  matchedRunbooks: Array<{
    id: string;
    title: string;
    category: string;
    successCount: number;
    executionCount: number;
  }>;
  memorySummaryForReasoning: string;
}

export async function runHindsightMemoryAgent(params: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId: string;
  serviceId?: string | null;
  serviceName?: string | null;
  searchQuery: string;
  category: string;
  triggeredByUserId?: string | null;
}): Promise<HindsightMemoryAgentOutput> {
  const tags = [
    params.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    ...(params.serviceName ? [params.serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')] : []),
  ];

  const recallOutcome = await recallIncidentMemory({
    organizationId: params.organizationId,
    organizationName: params.organizationName,
    bankId: params.bankId,
    incidentId: params.incidentId,
    query: params.searchQuery,
    budget: 'mid',
    tags,
    triggeredByUserId: params.triggeredByUserId,
  });

  // Also fetch relevant organizational runbooks stored in PostgreSQL
  const orgRunbooks = await db
    .select({
      id: runbooks.id,
      title: runbooks.title,
      category: runbooks.category,
      serviceId: runbooks.serviceId,
      successCount: runbooks.successCount,
      executionCount: runbooks.executionCount,
    })
    .from(runbooks)
    .where(
      params.serviceId
        ? and(eq(runbooks.organizationId, params.organizationId), eq(runbooks.serviceId, params.serviceId))
        : eq(runbooks.organizationId, params.organizationId),
    )
    .orderBy(desc(runbooks.successCount))
    .limit(5);

  const memoryLines =
    recallOutcome.status === 'SUCCESS' && recallOutcome.results.length > 0
      ? recallOutcome.results.map(
          (m, idx) =>
            `[Memory #${idx + 1} | ID: ${m.id} | Type: ${m.type}] ${m.text}${m.context ? ` (Context: ${m.context})` : ''}`,
        )
      : [
          `Hindsight Recall Status: ${recallOutcome.status}${recallOutcome.errorMessage ? ` — ${recallOutcome.errorMessage}` : ' — No prior memories matched this query yet.'}`,
        ];

  return {
    recallOutcome,
    matchedRunbooks: orgRunbooks,
    memorySummaryForReasoning: memoryLines.join('\n'),
  };
}
