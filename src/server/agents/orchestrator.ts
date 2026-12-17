import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiAnalysisSessions,
  incidentEvents,
  incidents,
  recommendations,
  rootCauseAnalyses,
  services,
} from '../../db/schema.ts';
import { computeTextSimilarityScore } from '../../shared/analyticsMath.ts';
import { GroqConfigurationError } from '../groq/groqClient.ts';
import { emitOrgEvent } from '../websocket/socketServer.ts';
import { runTriageAgent } from './triageAgent.ts';
import { runHindsightMemoryAgent, type HindsightMemoryAgentOutput } from './hindsightMemoryAgent.ts';
import { runRootCauseAgent } from './rootCauseAgent.ts';
import { runResolutionAgent } from './resolutionAgent.ts';

export async function runIncidentInvestigationOrchestrator(params: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId: string;
  triggeredByUserId: string;
  model: string;
  memoryMode: 'WITH_MEMORY' | 'WITHOUT_MEMORY';
  persistFindings?: boolean;
}) {
  const persistFindings = params.persistFindings ?? true;
  const startedAt = Date.now();

  const [incident] = await db
    .select()
    .from(incidents)
    .where(
      and(
        eq(incidents.id, params.incidentId),
        eq(incidents.organizationId, params.organizationId),
      ),
    )
    .limit(1);

  if (!incident) {
    throw new Error('Incident not found in organization');
  }

  let serviceName: string | null = null;
  if (incident.serviceId) {
    const [svc] = await db
      .select({ name: services.name })
      .from(services)
      .where(eq(services.id, incident.serviceId))
      .limit(1);
    serviceName = svc?.name ?? null;
  }

  const [session] = await db
    .insert(aiAnalysisSessions)
    .values({
      organizationId: params.organizationId,
      incidentId: params.incidentId,
      triggeredByUserId: params.triggeredByUserId,
      model: params.model,
      memoryMode: params.memoryMode,
      status: 'RUNNING',
      orchestratorStage: 'TRIAGE',
    })
    .returning();

  const emitProgress = (stage: string, status: string, detail?: string) => {
    emitOrgEvent(params.organizationId, 'investigation:progress', {
      sessionId: session.id,
      incidentId: params.incidentId,
      memoryMode: params.memoryMode,
      stage,
      status,
      detail,
    });
  };

  emitProgress('TRIAGE', 'RUNNING', 'Triage Agent analyzing symptoms and error artifacts');

  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalTokens = 0;

  try {
    // Gather candidate duplicates from PostgreSQL
    const otherIncidents = await db
      .select({
        id: incidents.id,
        incidentKey: incidents.incidentKey,
        title: incidents.title,
        description: incidents.description,
      })
      .from(incidents)
      .where(
        and(
          eq(incidents.organizationId, params.organizationId),
          ne(incidents.id, params.incidentId),
        ),
      )
      .orderBy(desc(incidents.createdAt))
      .limit(30);

    const candidateDuplicates = otherIncidents
      .map((other) => ({
        incidentKey: other.incidentKey,
        title: other.title,
        similarity: computeTextSimilarityScore(
          `${incident.title} ${incident.errorMessage}`,
          `${other.title} ${other.description}`,
        ),
      }))
      .filter((c) => c.similarity >= 0.25)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5);

    // STAGE 1: TRIAGE AGENT
    const triageRes = await runTriageAgent({
      model: params.model,
      incident: {
        incidentKey: incident.incidentKey,
        title: incident.title,
        description: incident.description,
        severity: incident.severity,
        category: incident.category,
        environment: incident.environment,
        errorMessage: incident.errorMessage,
        logs: incident.logs.slice(0, 8000),
        stackTrace: incident.stackTrace.slice(0, 6000),
        impactDescription: incident.impactDescription,
        serviceName,
      },
      candidateDuplicates,
    });

    totalPromptTokens += triageRes.usage.promptTokens;
    totalCompletionTokens += triageRes.usage.completionTokens;
    totalTokens += triageRes.usage.totalTokens;

    // STAGE 2: HINDSIGHT MEMORY AGENT (only in WITH_MEMORY mode)
    let memoryContext: HindsightMemoryAgentOutput | null = null;
    if (params.memoryMode === 'WITH_MEMORY') {
      await db
        .update(aiAnalysisSessions)
        .set({ orchestratorStage: 'HINDSIGHT_RECALL' })
        .where(eq(aiAnalysisSessions.id, session.id));
      emitProgress('HINDSIGHT_RECALL', 'RUNNING', 'Recalling organizational incident memory from Hindsight Cloud');

      memoryContext = await runHindsightMemoryAgent({
        organizationId: params.organizationId,
        organizationName: params.organizationName,
        bankId: params.bankId,
        incidentId: incident.id,
        serviceId: incident.serviceId,
        serviceName,
        searchQuery: triageRes.data.hindsightSearchQuery || `${incident.title} ${incident.errorMessage}`,
        category: incident.category,
        triggeredByUserId: params.triggeredByUserId,
      });
    }

    // STAGE 3: ROOT CAUSE ANALYSIS AGENT
    await db
      .update(aiAnalysisSessions)
      .set({ orchestratorStage: 'ROOT_CAUSE_ANALYSIS' })
      .where(eq(aiAnalysisSessions.id, session.id));
    emitProgress('ROOT_CAUSE_ANALYSIS', 'RUNNING', 'Root Cause Analysis Agent ranking evidence-backed hypotheses');

    const rcaRes = await runRootCauseAgent({
      model: params.model,
      triage: triageRes.data,
      rawIncident: {
        title: incident.title,
        description: incident.description,
        errorMessage: incident.errorMessage,
        logs: incident.logs.slice(0, 8000),
        stackTrace: incident.stackTrace.slice(0, 6000),
        environment: incident.environment,
      },
      memoryContext,
    });

    totalPromptTokens += rcaRes.usage.promptTokens;
    totalCompletionTokens += rcaRes.usage.completionTokens;
    totalTokens += rcaRes.usage.totalTokens;

    // STAGE 4: RESOLUTION AGENT
    await db
      .update(aiAnalysisSessions)
      .set({ orchestratorStage: 'RESOLUTION_PLANNING' })
      .where(eq(aiAnalysisSessions.id, session.id));
    emitProgress('RESOLUTION_PLANNING', 'RUNNING', 'Resolution Agent generating prioritized fixes & rollback plans');

    const resolutionRes = await runResolutionAgent({
      model: params.model,
      triage: triageRes.data,
      rca: rcaRes.data,
      memoryContext,
    });

    totalPromptTokens += resolutionRes.usage.promptTokens;
    totalCompletionTokens += resolutionRes.usage.completionTokens;
    totalTokens += resolutionRes.usage.totalTokens;

    const durationMs = Date.now() - startedAt;
    const combinedOutputs = {
      triage: triageRes.data,
      hindsightMemory: memoryContext
        ? {
            status: memoryContext.recallOutcome.status,
            operationRecordId: memoryContext.recallOutcome.operationRecordId,
            resultsCount: memoryContext.recallOutcome.results.length,
            results: memoryContext.recallOutcome.results,
            matchedRunbooks: memoryContext.matchedRunbooks,
            errorMessage: memoryContext.recallOutcome.errorMessage,
          }
        : null,
      rootCauseAnalysis: rcaRes.data,
      resolution: resolutionRes.data,
      candidateDuplicates,
    };

    const [updatedSession] = await db
      .update(aiAnalysisSessions)
      .set({
        status: 'COMPLETED',
        orchestratorStage: 'COMPLETED',
        agentOutputs: combinedOutputs,
        tokenUsage: {
          promptTokens: totalPromptTokens,
          completionTokens: totalCompletionTokens,
          totalTokens,
        },
        durationMs,
        completedAt: new Date(),
      })
      .where(eq(aiAnalysisSessions.id, session.id))
      .returning();

    if (persistFindings) {
      for (let idx = 0; idx < rcaRes.data.hypotheses.length; idx++) {
        const hyp = rcaRes.data.hypotheses[idx];
        await db.insert(rootCauseAnalyses).values({
          organizationId: params.organizationId,
          incidentId: params.incidentId,
          sessionId: session.id,
          hypothesisTitle: hyp.title,
          description: hyp.description,
          confidenceScore: hyp.confidence,
          rank: idx + 1,
          supportingEvidence: hyp.supportingEvidence,
          missingEvidence: hyp.missingEvidence,
          contributingFactors: hyp.contributingFactors,
        });
      }

      for (const rec of resolutionRes.data.recommendations) {
        await db.insert(recommendations).values({
          organizationId: params.organizationId,
          incidentId: params.incidentId,
          sessionId: session.id,
          title: rec.title,
          description: rec.description,
          rationale: rec.rationale,
          priority: rec.priority,
          riskLevel: rec.riskLevel,
          dependencies: rec.dependencies,
          rollbackPlan: rec.rollbackPlan,
          estimatedImpact: rec.estimatedImpact,
          sourceMemoryIds: rec.historicalReferenceIds,
          approvalStatus: 'PENDING',
        });
      }

      await db.insert(incidentEvents).values({
        organizationId: params.organizationId,
        incidentId: params.incidentId,
        actorUserId: params.triggeredByUserId,
        eventType: 'AI_INVESTIGATION_COMPLETED',
        summary: `Multi-agent investigation (${params.memoryMode}) completed using ${params.model}`,
        metadata: {
          sessionId: session.id,
          hypothesesCount: rcaRes.data.hypotheses.length,
          recommendationsCount: resolutionRes.data.recommendations.length,
          totalTokens,
        },
      });
    }

    emitProgress('COMPLETED', 'COMPLETED', 'Multi-agent investigation completed');
    return updatedSession;
  } catch (err) {
    const isConfigErr = err instanceof GroqConfigurationError;
    const status = isConfigErr ? 'CONFIGURATION_REQUIRED' : 'FAILED';
    const message = err instanceof Error ? err.message : 'Investigation orchestrator failed';

    const [failedSession] = await db
      .update(aiAnalysisSessions)
      .set({
        status,
        orchestratorStage: 'FAILED',
        errorMessage: message,
        durationMs: Date.now() - startedAt,
        completedAt: new Date(),
      })
      .where(eq(aiAnalysisSessions.id, session.id))
      .returning();

    emitProgress('FAILED', status, message);
    return failedSession;
  }
}
