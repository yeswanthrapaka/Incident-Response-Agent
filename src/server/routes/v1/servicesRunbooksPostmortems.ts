import { Router } from 'express';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  incidentEvents,
  incidents,
  postmortems,
  resolutions,
  rootCauseAnalyses,
  runbookExecutions,
  runbooks,
  serviceDependencies,
  services,
} from '../../../db/schema.ts';
import {
  createDependencySchema,
  createServiceSchema,
  runbookExecutionSchema,
  runbookSchema,
  updatePostmortemSchema,
} from '../../../shared/schemas.ts';
import { runPostmortemAgent } from '../../agents/postmortemAgent.ts';
import { GroqConfigurationError } from '../../groq/groqClient.ts';
import { recordAuditLog } from '../../middleware/audit.ts';
import { requireAuth, requireOrgContext, type AuthRequest } from '../../middleware/auth.ts';

export const servicesRunbooksPostmortemsRouter = Router();

// SERVICES
servicesRunbooksPostmortemsRouter.get(
  '/services',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const orgId = req.orgContext!.organizationId;
      const [serviceRows, depRows, incidentRows] = await Promise.all([
        db.select().from(services).where(eq(services.organizationId, orgId)).orderBy(services.name),
        db.select().from(serviceDependencies).where(eq(serviceDependencies.organizationId, orgId)),
        db
          .select({
            id: incidents.id,
            serviceId: incidents.serviceId,
            status: incidents.status,
            severity: incidents.severity,
          })
          .from(incidents)
          .where(eq(incidents.organizationId, orgId)),
      ]);

      const enriched = serviceRows.map((svc) => {
        const svcIncidents = incidentRows.filter((i) => i.serviceId === svc.id);
        const activeCount = svcIncidents.filter(
          (i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED',
        ).length;
        return {
          ...svc,
          totalIncidents: svcIncidents.length,
          activeIncidents: activeCount,
        };
      });

      res.json({ services: enriched, dependencies: depRows });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load service inventory' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/services',
  requireAuth,
  requireOrgContext('service:write'),
  async (req: AuthRequest, res) => {
    const parsed = createServiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    try {
      const [created] = await db
        .insert(services)
        .values({
          organizationId: req.orgContext!.organizationId,
          name: parsed.data.name,
          slug: `${slug}-${Math.random().toString(36).slice(2, 5)}`,
          description: parsed.data.description,
          environment: parsed.data.environment,
          criticality: parsed.data.criticality,
          healthStatus: parsed.data.healthStatus,
          ownerUserId: parsed.data.ownerUserId ?? req.authUser!.id,
          teamId: parsed.data.teamId ?? null,
          repositoryUrl: parsed.data.repositoryUrl,
        })
        .returning();

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'SERVICE_CREATED',
        resourceType: 'service',
        resourceId: created.id,
        req,
        details: { name: created.name },
      });

      res.status(201).json({ service: created });
    } catch (err) {
      res.status(500).json({ error: 'Failed to create service' });
    }
  },
);

servicesRunbooksPostmortemsRouter.patch(
  '/services/:id',
  requireAuth,
  requireOrgContext('service:write'),
  async (req: AuthRequest, res) => {
    const parsed = createServiceSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid service update payload' });
      return;
    }
    try {
      const [updated] = await db
        .update(services)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(
          and(
            eq(services.id, String(req.params.id)),
            eq(services.organizationId, req.orgContext!.organizationId),
          ),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Service not found' });
        return;
      }
      res.json({ service: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update service' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/services/dependencies',
  requireAuth,
  requireOrgContext('service:write'),
  async (req: AuthRequest, res) => {
    const parsed = createDependencySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid dependency payload' });
      return;
    }
    if (parsed.data.sourceServiceId === parsed.data.targetServiceId) {
      res.status(400).json({ error: 'A service cannot depend on itself' });
      return;
    }

    try {
      const [dep] = await db
        .insert(serviceDependencies)
        .values({
          organizationId: req.orgContext!.organizationId,
          ...parsed.data,
        })
        .returning();
      res.status(201).json({ dependency: dep });
    } catch (err) {
      res.status(500).json({ error: 'Failed to create dependency (may already exist)' });
    }
  },
);

servicesRunbooksPostmortemsRouter.delete(
  '/services/dependencies/:id',
  requireAuth,
  requireOrgContext('service:write'),
  async (req: AuthRequest, res) => {
    try {
      await db
        .delete(serviceDependencies)
        .where(
          and(
            eq(serviceDependencies.id, String(req.params.id)),
            eq(serviceDependencies.organizationId, req.orgContext!.organizationId),
          ),
        );
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete dependency' });
    }
  },
);

// RUNBOOKS
servicesRunbooksPostmortemsRouter.get(
  '/runbooks',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const orgId = req.orgContext!.organizationId;
      const q = (req.query['q'] as string | undefined)?.trim() || '';
      const conditions = [eq(runbooks.organizationId, orgId)];
      if (q) {
        conditions.push(
          or(ilike(runbooks.title, `%${q}%`), ilike(runbooks.category, `%${q}%`), ilike(runbooks.contentMarkdown, `%${q}%`))!,
        );
      }

      const rows = await db
        .select({
          runbook: runbooks,
          serviceName: services.name,
        })
        .from(runbooks)
        .leftJoin(services, eq(runbooks.serviceId, services.id))
        .where(and(...conditions))
        .orderBy(desc(runbooks.updatedAt));

      res.json({
        runbooks: rows.map((r) => ({ ...r.runbook, serviceName: r.serviceName })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load runbooks' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/runbooks',
  requireAuth,
  requireOrgContext('runbook:write'),
  async (req: AuthRequest, res) => {
    const parsed = runbookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    try {
      const [created] = await db
        .insert(runbooks)
        .values({
          organizationId: req.orgContext!.organizationId,
          serviceId: parsed.data.serviceId ?? null,
          title: parsed.data.title,
          category: parsed.data.category,
          contentMarkdown: parsed.data.contentMarkdown,
          authorUserId: req.authUser!.id,
        })
        .returning();

      res.status(201).json({ runbook: created });
    } catch (err) {
      res.status(500).json({ error: 'Failed to create runbook' });
    }
  },
);

servicesRunbooksPostmortemsRouter.patch(
  '/runbooks/:id',
  requireAuth,
  requireOrgContext('runbook:write'),
  async (req: AuthRequest, res) => {
    const parsed = runbookSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid runbook payload' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(runbooks)
        .where(
          and(
            eq(runbooks.id, String(req.params.id)),
            eq(runbooks.organizationId, req.orgContext!.organizationId),
          ),
        )
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Runbook not found' });
        return;
      }

      const [updated] = await db
        .update(runbooks)
        .set({
          ...parsed.data,
          version: existing.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(runbooks.id, existing.id))
        .returning();

      res.json({ runbook: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update runbook' });
    }
  },
);

servicesRunbooksPostmortemsRouter.delete(
  '/runbooks/:id',
  requireAuth,
  requireOrgContext('runbook:write'),
  async (req: AuthRequest, res) => {
    try {
      await db
        .delete(runbooks)
        .where(
          and(
            eq(runbooks.id, String(req.params.id)),
            eq(runbooks.organizationId, req.orgContext!.organizationId),
          ),
        );
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete runbook' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/runbooks/:id/execute',
  requireAuth,
  requireOrgContext('resolution:record'),
  async (req: AuthRequest, res) => {
    const parsed = runbookExecutionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid execution outcome' });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    const runbookId = String(req.params.id);

    try {
      const [rb] = await db
        .select()
        .from(runbooks)
        .where(and(eq(runbooks.id, runbookId), eq(runbooks.organizationId, orgId)))
        .limit(1);
      if (!rb) {
        res.status(404).json({ error: 'Runbook not found' });
        return;
      }

      const [execution] = await db
        .insert(runbookExecutions)
        .values({
          organizationId: orgId,
          runbookId,
          incidentId: parsed.data.incidentId ?? null,
          executedByUserId: req.authUser!.id,
          outcome: parsed.data.outcome,
          notes: parsed.data.notes,
          durationMinutes: parsed.data.durationMinutes,
        })
        .returning();

      const [updatedRb] = await db
        .update(runbooks)
        .set({
          executionCount: rb.executionCount + 1,
          successCount:
            parsed.data.outcome === 'SUCCESSFUL' ? rb.successCount + 1 : rb.successCount,
          updatedAt: new Date(),
        })
        .where(eq(runbooks.id, runbookId))
        .returning();

      res.status(201).json({ execution, runbook: updatedRb });
    } catch (err) {
      res.status(500).json({ error: 'Failed to record runbook execution' });
    }
  },
);

// POSTMORTEMS
servicesRunbooksPostmortemsRouter.get(
  '/postmortems',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          postmortem: postmortems,
          incidentKey: incidents.incidentKey,
          incidentTitle: incidents.title,
          severity: incidents.severity,
        })
        .from(postmortems)
        .innerJoin(incidents, eq(postmortems.incidentId, incidents.id))
        .where(eq(postmortems.organizationId, req.orgContext!.organizationId))
        .orderBy(desc(postmortems.updatedAt));

      res.json({
        postmortems: rows.map((r) => ({
          ...r.postmortem,
          incidentKey: r.incidentKey,
          incidentTitle: r.incidentTitle,
          severity: r.severity,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch postmortems' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/postmortems/incident/:incidentId/generate',
  requireAuth,
  requireOrgContext('postmortem:write'),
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

      const [events, rcas, resList] = await Promise.all([
        db
          .select()
          .from(incidentEvents)
          .where(eq(incidentEvents.incidentId, incidentId))
          .orderBy(incidentEvents.createdAt),
        db
          .select()
          .from(rootCauseAnalyses)
          .where(eq(rootCauseAnalyses.incidentId, incidentId))
          .orderBy(rootCauseAnalyses.rank),
        db.select().from(resolutions).where(eq(resolutions.incidentId, incidentId)),
      ]);

      const timeline = events.map((e) => ({
        time: e.createdAt.toISOString(),
        event: e.summary,
      }));

      let generatedData: {
        executiveSummary: string;
        incidentDescription: string;
        impactAssessment: string;
        detectionDetails: string;
        rootCause: string;
        contributingFactors: string[];
        resolutionProcess: string;
        recoveryInformation: string;
        whatWentWell: string[];
        whatWentWrong: string[];
        lessonsLearned: string[];
        preventiveActions: string[];
        followUpTasks: Array<{ title: string; owner?: string; status?: string }>;
      };

      try {
        const aiResult = await runPostmortemAgent({
          model: req.orgContext!.groqModel,
          incidentData: {
            incidentKey: incident.incidentKey,
            title: incident.title,
            description: incident.description,
            severity: incident.severity,
            category: incident.category,
            environment: incident.environment,
            source: incident.source,
            impactDescription: incident.impactDescription,
            detectedAt: incident.detectedAt,
            acknowledgedAt: incident.acknowledgedAt,
            resolvedAt: incident.resolvedAt,
          },
          timeline,
          rootCauses: rcas,
          resolutions: resList,
        });
        generatedData = aiResult.data;
      } catch (err) {
        if (err instanceof GroqConfigurationError) {
          // Honest deterministic fallback draft from actual DB records when Groq API key is not configured
          generatedData = {
            executiveSummary: `Incident ${incident.incidentKey} (${incident.severity}) affected ${incident.environment}: ${incident.title}. (Drafted from database records; configure GROQ_API_KEY for AI synthesis.)`,
            incidentDescription: incident.description,
            impactAssessment: incident.impactDescription || 'Impact assessment pending engineering review.',
            detectionDetails: `Detected via ${incident.source} at ${incident.detectedAt.toISOString()}.`,
            rootCause: rcas[0]?.description || 'Root cause pending final engineering confirmation.',
            contributingFactors: rcas[0]?.contributingFactors || [],
            resolutionProcess: resList[0]?.summary || 'Resolution steps pending recording.',
            recoveryInformation: incident.resolvedAt
              ? `Recovered at ${incident.resolvedAt.toISOString()}.`
              : 'Incident still active.',
            whatWentWell: [],
            whatWentWrong: resList[0]?.failedApproaches || [],
            lessonsLearned: [],
            preventiveActions: [],
            followUpTasks: [],
          };
        } else {
          throw err;
        }
      }

      const [saved] = await db
        .insert(postmortems)
        .values({
          organizationId: orgId,
          incidentId,
          authorUserId: req.authUser!.id,
          status: 'DRAFT',
          timeline,
          ...generatedData,
        })
        .onConflictDoUpdate({
          target: postmortems.incidentId,
          set: {
            timeline,
            ...generatedData,
            updatedAt: new Date(),
          },
        })
        .returning();

      res.status(201).json({ postmortem: saved });
    } catch (err) {
      console.error('Generate postmortem failed:', err);
      res.status(500).json({ error: 'Failed to generate postmortem' });
    }
  },
);

servicesRunbooksPostmortemsRouter.patch(
  '/postmortems/:id',
  requireAuth,
  requireOrgContext('postmortem:write'),
  async (req: AuthRequest, res) => {
    const parsed = updatePostmortemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    try {
      const [updated] = await db
        .update(postmortems)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(
          and(
            eq(postmortems.id, String(req.params.id)),
            eq(postmortems.organizationId, req.orgContext!.organizationId),
          ),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Postmortem not found' });
        return;
      }
      res.json({ postmortem: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update postmortem' });
    }
  },
);

servicesRunbooksPostmortemsRouter.post(
  '/postmortems/:id/approve',
  requireAuth,
  requireOrgContext('postmortem:approve'),
  async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(postmortems)
        .set({
          status: 'APPROVED',
          approvedByUserId: req.authUser!.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(postmortems.id, String(req.params.id)),
            eq(postmortems.organizationId, req.orgContext!.organizationId),
          ),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Postmortem not found' });
        return;
      }
      res.json({ postmortem: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to approve postmortem' });
    }
  },
);
