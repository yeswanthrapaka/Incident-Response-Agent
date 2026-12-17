import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../db/index.ts';
import {
  aiAnalysisSessions,
  evaluationRuns,
  incidentEvents,
  incidents,
  memoryOperations,
  recommendations,
  resolutions,
  rootCauseAnalyses,
  services,
} from '../../../db/schema.ts';
import { hindsightQuerySchema, recordResolutionSchema } from '../../../shared/schemas.ts';
import { calculateDurationMinutes } from '../../../shared/analyticsMath.ts';
import { runIncidentInvestigationOrchestrator } from '../../agents/orchestrator.ts';
import { runMemoryLearningAgent } from '../../agents/memoryLearningAgent.ts';
import {
  checkHindsightHealth,
  getMemoryOperationsHistory,
  listRemoteBankMemories,
  recallIncidentMemory,
  retainIncidentKnowledge,
  retryFailedMemoryOperation,
} from '../../hindsight/hindsightService.ts';
import { recordAuditLog } from '../../middleware/audit.ts';
import { requireAuth, requireOrgContext, type AuthRequest } from '../../middleware/auth.ts';
import { notifyOrganizationMembers } from '../../services/notificationService.ts';
import { emitOrgEvent } from '../../websocket/socketServer.ts';

export const investigationsAndMemoryRouter = Router();

// POST /api/v1/investigations/incidents/:incidentId/run
investigationsAndMemoryRouter.post(
  '/investigations/incidents/:incidentId/run',
  requireAuth,
  requireOrgContext('ai:investigate'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      memoryMode: z.enum(['WITH_MEMORY', 'WITHOUT_MEMORY']).default('WITH_MEMORY'),
      model: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid investigation trigger payload' });
      return;
    }

    try {
      const session = await runIncidentInvestigationOrchestrator({
        organizationId: req.orgContext!.organizationId,
        organizationName: req.orgContext!.organizationName,
        bankId: req.orgContext!.hindsightBankId,
        incidentId: String(req.params.incidentId),
        triggeredByUserId: req.authUser!.id,
        model: parsed.data.model || req.orgContext!.groqModel,
        memoryMode: parsed.data.memoryMode,
        persistFindings: true,
      });

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'AI_INVESTIGATION_RUN',
        resourceType: 'ai_analysis_session',
        resourceId: session.id,
        req,
        details: {
          incidentId: req.params.incidentId,
          memoryMode: parsed.data.memoryMode,
          status: session.status,
        },
      });

      if (session.status === 'COMPLETED') {
        notifyOrganizationMembers({
          organizationId: req.orgContext!.organizationId,
          incidentId: String(req.params.incidentId),
          type: 'INVESTIGATION_COMPLETED',
          title: 'AI Investigation Completed',
          message: `Multi-agent analysis finished (${parsed.data.memoryMode})`,
        });
      }

      res.json({ session });
    } catch (err) {
      console.error('Investigation run failed:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Investigation execution failed',
      });
    }
  },
);

// GET /api/v1/investigations/incidents/:incidentId
investigationsAndMemoryRouter.get(
  '/investigations/incidents/:incidentId',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const orgId = req.orgContext!.organizationId;
      const incidentId = String(req.params.incidentId);

      const [sessions, rcas, recs] = await Promise.all([
        db
          .select()
          .from(aiAnalysisSessions)
          .where(
            and(
              eq(aiAnalysisSessions.organizationId, orgId),
              eq(aiAnalysisSessions.incidentId, incidentId),
            ),
          )
          .orderBy(desc(aiAnalysisSessions.createdAt)),
        db
          .select()
          .from(rootCauseAnalyses)
          .where(
            and(
              eq(rootCauseAnalyses.organizationId, orgId),
              eq(rootCauseAnalyses.incidentId, incidentId),
            ),
          )
          .orderBy(rootCauseAnalyses.rank),
        db
          .select()
          .from(recommendations)
          .where(
            and(
              eq(recommendations.organizationId, orgId),
              eq(recommendations.incidentId, incidentId),
            ),
          )
          .orderBy(desc(recommendations.createdAt)),
      ]);

      res.json({ sessions, rootCauseAnalyses: rcas, recommendations: recs });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load investigation workspace data' });
    }
  },
);

// POST /api/v1/root-causes/:id/verify
investigationsAndMemoryRouter.post(
  '/root-causes/:id/verify',
  requireAuth,
  requireOrgContext('incident:edit'),
  async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(rootCauseAnalyses)
        .set({ isVerified: true, verifiedByUserId: req.authUser!.id })
        .where(
          and(
            eq(rootCauseAnalyses.id, String(req.params.id)),
            eq(rootCauseAnalyses.organizationId, req.orgContext!.organizationId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Root cause hypothesis not found' });
        return;
      }

      res.json({ rootCause: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to verify root cause' });
    }
  },
);

// POST /api/v1/recommendations/:id/decision
investigationsAndMemoryRouter.post(
  '/recommendations/:id/decision',
  requireAuth,
  requireOrgContext('recommendation:approve'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      decision: z.enum(['APPROVED', 'REJECTED', 'COMPLETED']),
      rejectionReason: z.string().max(1000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recommendation decision' });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    try {
      const [updated] = await db
        .update(recommendations)
        .set({
          approvalStatus: parsed.data.decision,
          approvedByUserId: req.authUser!.id,
          approvedAt: new Date(),
          rejectionReason: parsed.data.rejectionReason,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(recommendations.id, String(req.params.id)),
            eq(recommendations.organizationId, orgId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Recommendation not found' });
        return;
      }

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId: updated.incidentId,
        actorUserId: req.authUser!.id,
        eventType: `RECOMMENDATION_${parsed.data.decision}`,
        summary: `Human decision (${parsed.data.decision}) recorded for "${updated.title}"`,
        metadata: { recommendationId: updated.id, decision: parsed.data.decision },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.authUser!.id,
        action: `RECOMMENDATION_${parsed.data.decision}`,
        resourceType: 'recommendation',
        resourceId: updated.id,
        req,
      });

      emitOrgEvent(orgId, 'recommendation:updated', updated);
      res.json({ recommendation: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to record recommendation decision' });
    }
  },
);

// POST /api/v1/resolutions/incidents/:incidentId
investigationsAndMemoryRouter.post(
  '/resolutions/incidents/:incidentId',
  requireAuth,
  requireOrgContext('resolution:record'),
  async (req: AuthRequest, res) => {
    const parsed = recordResolutionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.incidentId);

    try {
      const [incident] = await db
        .select()
        .from(incidents)
        .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
        .limit(1);

      if (!incident) {
        res.status(404).json({ error: 'Incident not found' });
        return;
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

      const [resolution] = await db
        .insert(resolutions)
        .values({
          organizationId: orgId,
          incidentId,
          recommendationId: parsed.data.recommendationId ?? null,
          resolvedByUserId: req.authUser!.id,
          summary: parsed.data.summary,
          stepsExecuted: parsed.data.stepsExecuted,
          outcome: parsed.data.outcome,
          failedApproaches: parsed.data.failedApproaches,
          verificationNotes: parsed.data.verificationNotes,
          retainedToMemory: false,
        })
        .returning();

      if (parsed.data.outcome === 'SUCCESSFUL' && incident.status !== 'RESOLVED' && incident.status !== 'CLOSED') {
        await db
          .update(incidents)
          .set({
            status: 'RESOLVED',
            resolvedAt: new Date(),
            acknowledgedAt: incident.acknowledgedAt ?? new Date(),
            updatedAt: new Date(),
          })
          .where(eq(incidents.id, incidentId));
      }

      let retainResult = null;
      if (parsed.data.retainToHindsight && req.orgContext!.permissions.includes('memory:retain')) {
        const rcas = await db
          .select()
          .from(rootCauseAnalyses)
          .where(eq(rootCauseAnalyses.incidentId, incidentId))
          .orderBy(rootCauseAnalyses.rank)
          .limit(1);

        retainResult = await runMemoryLearningAgent({
          organizationId: orgId,
          organizationName: req.orgContext!.organizationName,
          bankId: req.orgContext!.hindsightBankId,
          incident: {
            id: incident.id,
            incidentKey: incident.incidentKey,
            title: incident.title,
            description: incident.description,
            severity: incident.severity,
            category: incident.category,
            environment: incident.environment,
            serviceName,
            errorMessage: incident.errorMessage,
          },
          resolution: {
            id: resolution.id,
            summary: resolution.summary,
            outcome: resolution.outcome as 'SUCCESSFUL' | 'PARTIAL' | 'FAILED',
            stepsExecuted: resolution.stepsExecuted,
            failedApproaches: resolution.failedApproaches,
            verificationNotes: resolution.verificationNotes,
            retainedToMemory: resolution.retainedToMemory,
          },
          rootCauseSummary: rcas[0]?.description,
          triggeredByUserId: req.authUser!.id,
        });

        if (retainResult.retainOutcome?.status === 'FAILED') {
          notifyOrganizationMembers({
            organizationId: orgId,
            incidentId,
            type: 'MEMORY_OPERATION_FAILED',
            title: `Hindsight Retain Failed (${incident.incidentKey})`,
            message: retainResult.retainOutcome.errorMessage || 'Unable to store memory in Hindsight Cloud',
          });
        }
      }

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId,
        actorUserId: req.authUser!.id,
        eventType: 'RESOLUTION_RECORDED',
        summary: `Resolution outcome (${resolution.outcome}) recorded: ${resolution.summary.slice(0, 120)}`,
        metadata: { resolutionId: resolution.id, outcome: resolution.outcome },
      });

      res.status(201).json({ resolution, retainResult });
    } catch (err) {
      console.error('Record resolution failed:', err);
      res.status(500).json({ error: 'Failed to record resolution' });
    }
  },
);

// HINDSIGHT MEMORY ENDPOINTS
investigationsAndMemoryRouter.get(
  '/memory/status',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    const health = await checkHindsightHealth();
    res.json({
      ...health,
      bankId: req.orgContext!.hindsightBankId,
    });
  },
);

investigationsAndMemoryRouter.get(
  '/memory/operations',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const limit = Math.min(Number(req.query['limit'] || 50), 100);
      const operations = await getMemoryOperationsHistory(req.orgContext!.organizationId, limit);
      res.json({ operations });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load memory operations' });
    }
  },
);

investigationsAndMemoryRouter.get(
  '/memory/remote',
  requireAuth,
  requireOrgContext('memory:recall'),
  async (req: AuthRequest, res) => {
    try {
      const q = (req.query['q'] as string | undefined)?.trim();
      const data = await listRemoteBankMemories(req.orgContext!.hindsightBankId, 30, q);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        configured: true,
        items: [],
        total: 0,
        error: err instanceof Error ? err.message : 'Failed to list Hindsight memories',
      });
    }
  },
);

investigationsAndMemoryRouter.post(
  '/memory/recall',
  requireAuth,
  requireOrgContext('memory:recall'),
  async (req: AuthRequest, res) => {
    const parsed = hindsightQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recall query', details: parsed.error.flatten() });
      return;
    }

    const outcome = await recallIncidentMemory({
      organizationId: req.orgContext!.organizationId,
      organizationName: req.orgContext!.organizationName,
      bankId: req.orgContext!.hindsightBankId,
      query: parsed.data.query,
      budget: parsed.data.budget,
      tags: parsed.data.tags,
      triggeredByUserId: req.authUser!.id,
    });

    res.json(outcome);
  },
);

investigationsAndMemoryRouter.post(
  '/memory/retain',
  requireAuth,
  requireOrgContext('memory:retain'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      documentId: z.string().min(3).max(160),
      content: z.string().min(10).max(20000),
      context: z.string().min(3).max(500),
      incidentId: z.string().uuid().nullable().optional(),
      tags: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid retain payload', details: parsed.error.flatten() });
      return;
    }

    const outcome = await retainIncidentKnowledge({
      organizationId: req.orgContext!.organizationId,
      organizationName: req.orgContext!.organizationName,
      bankId: req.orgContext!.hindsightBankId,
      incidentId: parsed.data.incidentId ?? null,
      documentId: parsed.data.documentId,
      content: parsed.data.content,
      context: parsed.data.context,
      tags: parsed.data.tags,
      triggeredByUserId: req.authUser!.id,
    });

    res.json(outcome);
  },
);

investigationsAndMemoryRouter.post(
  '/memory/operations/:id/retry',
  requireAuth,
  requireOrgContext('memory:retain'),
  async (req: AuthRequest, res) => {
    try {
      const outcome = await retryFailedMemoryOperation({
        operationId: String(req.params.id),
        organizationId: req.orgContext!.organizationId,
        organizationName: req.orgContext!.organizationName,
        userId: req.authUser!.id,
      });
      res.json(outcome);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Retry failed' });
    }
  },
);

// MEMORY IMPACT EVALUATION ENGINE (Mode A vs Mode B)
investigationsAndMemoryRouter.post(
  '/evaluations/incidents/:incidentId/run',
  requireAuth,
  requireOrgContext('ai:investigate'),
  async (req: AuthRequest, res) => {
    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.incidentId);

    try {
      const [incident] = await db
        .select()
        .from(incidents)
        .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
        .limit(1);

      if (!incident) {
        res.status(404).json({ error: 'Incident not found' });
        return;
      }

      const modeASession = await runIncidentInvestigationOrchestrator({
        organizationId: orgId,
        organizationName: req.orgContext!.organizationName,
        bankId: req.orgContext!.hindsightBankId,
        incidentId,
        triggeredByUserId: req.authUser!.id,
        model: req.orgContext!.groqModel,
        memoryMode: 'WITHOUT_MEMORY',
        persistFindings: false,
      });

      const modeBSession = await runIncidentInvestigationOrchestrator({
        organizationId: orgId,
        organizationName: req.orgContext!.organizationName,
        bankId: req.orgContext!.hindsightBankId,
        incidentId,
        triggeredByUserId: req.authUser!.id,
        model: req.orgContext!.groqModel,
        memoryMode: 'WITH_MEMORY',
        persistFindings: false,
      });

      const modeBOutputs = modeBSession.agentOutputs as Record<string, unknown>;
      const hindsightBlock = (modeBOutputs['hindsightMemory'] || {}) as {
        resultsCount?: number;
        results?: Array<{ id: string }>;
        status?: string;
      };
      const resolutionBlock = (modeBOutputs['resolution'] || {}) as {
        recommendations?: Array<{ historicalReferenceIds?: string[] }>;
      };

      const historicalMemoriesRetrieved = hindsightBlock.resultsCount ?? 0;
      const reusedFixCount = (resolutionBlock.recommendations ?? []).filter(
        (r) => Array.isArray(r.historicalReferenceIds) && r.historicalReferenceIds.length > 0,
      ).length;

      const actualResolutionMinutes = calculateDurationMinutes(
        incident.detectedAt,
        incident.resolvedAt,
      );

      const [evalRun] = await db
        .insert(evaluationRuns)
        .values({
          organizationId: orgId,
          incidentId,
          triggeredByUserId: req.authUser!.id,
          modeASessionId: modeASession.id,
          modeBSessionId: modeBSession.id,
          historicalMemoriesRetrieved,
          relevantContextCount: historicalMemoriesRetrieved,
          reusedFixCount,
          avoidedRepeatedTroubleshooting: reusedFixCount > 0,
          modeADurationMs: modeASession.durationMs,
          modeBDurationMs: modeBSession.durationMs,
          actualResolutionMinutes:
            actualResolutionMinutes !== null ? Math.round(actualResolutionMinutes) : null,
          qualitativeComparison: {
            modeAStatus: modeASession.status,
            modeBStatus: modeBSession.status,
            hindsightStatus: hindsightBlock.status || 'UNKNOWN',
            modeATokens: modeASession.tokenUsage,
            modeBTokens: modeBSession.tokenUsage,
            note: 'Measured durations reflect AI orchestration runtime and recorded incident timestamps; qualitative comparison contrasts Mode A (no memory) vs Mode B (with Hindsight memory).',
          },
          status:
            modeASession.status === 'COMPLETED' && modeBSession.status === 'COMPLETED'
              ? 'COMPLETED'
              : modeBSession.status,
        })
        .returning();

      res.status(201).json({
        evaluationRun: evalRun,
        modeASession,
        modeBSession,
      });
    } catch (err) {
      console.error('Evaluation run failed:', err);
      res.status(500).json({ error: 'Failed to execute memory impact evaluation' });
    }
  },
);

investigationsAndMemoryRouter.get(
  '/evaluations',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          evaluation: evaluationRuns,
          incidentKey: incidents.incidentKey,
          incidentTitle: incidents.title,
        })
        .from(evaluationRuns)
        .innerJoin(incidents, eq(evaluationRuns.incidentId, incidents.id))
        .where(eq(evaluationRuns.organizationId, req.orgContext!.organizationId))
        .orderBy(desc(evaluationRuns.createdAt))
        .limit(50);

      const sessionIds = rows
        .flatMap((r) => [r.evaluation.modeASessionId, r.evaluation.modeBSessionId])
        .filter((id): id is string => Boolean(id));

      const sessions =
        sessionIds.length > 0
          ? await db
              .select()
              .from(aiAnalysisSessions)
              .where(eq(aiAnalysisSessions.organizationId, req.orgContext!.organizationId))
          : [];
      const sessionMap = new Map(sessions.map((s) => [s.id, s]));

      res.json({
        evaluations: rows.map((r) => ({
          ...r.evaluation,
          incidentKey: r.incidentKey,
          incidentTitle: r.incidentTitle,
          modeASession: r.evaluation.modeASessionId
            ? sessionMap.get(r.evaluation.modeASessionId) || null
            : null,
          modeBSession: r.evaluation.modeBSessionId
            ? sessionMap.get(r.evaluation.modeBSessionId) || null
            : null,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch evaluation runs' });
    }
  },
);
