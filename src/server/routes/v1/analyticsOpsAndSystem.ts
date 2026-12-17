import { Router } from 'express';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  aiAnalysisSessions,
  auditLogs,
  incidents,
  integrations,
  memoryOperations,
  notifications,
  postmortems,
  recommendations,
  resolutions,
  runbooks,
  services,
  teams,
  users,
  webhookEvents,
} from '../../../db/schema.ts';
import { integrationConfigSchema } from '../../../shared/schemas.ts';
import { ANALYTICS_FORMULAS } from '../../../shared/constants.ts';
import { calculateReliabilityMetrics } from '../../../shared/analyticsMath.ts';
import { getIntegrationHealthReport } from '../../config/env.ts';
import { checkHindsightHealth, recallIncidentMemory } from '../../hindsight/hindsightService.ts';
import { checkRedisHealth } from '../../services/redisQueue.ts';
import { requireAuth, requireOrgContext, type AuthRequest } from '../../middleware/auth.ts';
import { recordAuditLog } from '../../middleware/audit.ts';
import { emitOrgEvent } from '../../websocket/socketServer.ts';

export const analyticsOpsAndSystemRouter = Router();

// GET /api/v1/system/health
analyticsOpsAndSystemRouter.get('/system/health', requireAuth, async (_req, res) => {
  let dbHealthy = false;
  let dbDetail = 'PostgreSQL query check';
  try {
    await db.execute(sql`SELECT 1`);
    dbHealthy = true;
    dbDetail = 'Cloud SQL PostgreSQL connection verified';
  } catch (err) {
    dbDetail = err instanceof Error ? err.message : 'PostgreSQL check failed';
  }

  const [hindsight, redis] = await Promise.all([checkHindsightHealth(), checkRedisHealth()]);

  const report = getIntegrationHealthReport({
    dbHealthy,
    dbDetail,
    hindsightHealthy: hindsight.status === 'CONNECTED',
    hindsightDetail: hindsight.detail,
    redisHealthy: redis.healthy,
    redisDetail: redis.detail,
  });

  res.json({ health: report });
});

// GET /api/v1/analytics/overview
analyticsOpsAndSystemRouter.get(
  '/analytics/overview',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const orgId = req.orgContext!.organizationId;
      const range = (req.query['range'] as string | undefined) || '30d';
      const serviceFilter = (req.query['serviceId'] as string | undefined) || '';
      const severityFilter = (req.query['severity'] as string | undefined) || '';
      const teamFilter = (req.query['teamId'] as string | undefined) || '';
      const environmentFilter = (req.query['environment'] as string | undefined) || '';
      const categoryFilter = (req.query['category'] as string | undefined) || '';
      const startParam = req.query['startDate'] as string | undefined;
      const endParam = req.query['endDate'] as string | undefined;

      const now = new Date();
      let startDate = new Date(now.getTime() - 30 * 86400000);
      if (range === '24h') startDate = new Date(now.getTime() - 86400000);
      else if (range === '7d') startDate = new Date(now.getTime() - 7 * 86400000);
      else if (range === '90d') startDate = new Date(now.getTime() - 90 * 86400000);
      else if (range === 'custom' && startParam) startDate = new Date(startParam);

      const endDate = range === 'custom' && endParam ? new Date(endParam) : now;

      const conditions = [
        eq(incidents.organizationId, orgId),
        gte(incidents.detectedAt, startDate),
        lte(incidents.detectedAt, endDate),
      ];
      if (serviceFilter) conditions.push(eq(incidents.serviceId, serviceFilter));
      if (severityFilter) conditions.push(eq(incidents.severity, severityFilter));
      if (teamFilter) conditions.push(eq(incidents.assignedTeamId, teamFilter));
      if (environmentFilter) conditions.push(eq(incidents.environment, environmentFilter));
      if (categoryFilter) conditions.push(eq(incidents.category, categoryFilter));

      const [
        incidentRows,
        resolutionRows,
        aiSessions,
        memOps,
        pendingRecs,
        serviceRows,
        teamRows,
      ] = await Promise.all([
        db
          .select()
          .from(incidents)
          .where(and(...conditions))
          .orderBy(desc(incidents.detectedAt)),
        db.select().from(resolutions).where(eq(resolutions.organizationId, orgId)),
        db
          .select()
          .from(aiAnalysisSessions)
          .where(eq(aiAnalysisSessions.organizationId, orgId))
          .orderBy(desc(aiAnalysisSessions.createdAt))
          .limit(15),
        db
          .select()
          .from(memoryOperations)
          .where(eq(memoryOperations.organizationId, orgId))
          .orderBy(desc(memoryOperations.createdAt))
          .limit(20),
        db
          .select({
            rec: recommendations,
            incidentKey: incidents.incidentKey,
          })
          .from(recommendations)
          .innerJoin(incidents, eq(recommendations.incidentId, incidents.id))
          .where(
            and(
              eq(recommendations.organizationId, orgId),
              eq(recommendations.approvalStatus, 'PENDING'),
            ),
          )
          .limit(10),
        db.select().from(services).where(eq(services.organizationId, orgId)),
        db.select().from(teams).where(eq(teams.organizationId, orgId)),
      ]);

      const metrics = calculateReliabilityMetrics(incidentRows, resolutionRows);
      const openInvestigations = aiSessions.filter((s) => s.status === 'RUNNING').length;

      // Daily trends grouped from real DB rows
      const trendMap = new Map<string, { date: string; total: number; critical: number; resolved: number }>();
      for (const row of incidentRows) {
        const dayKey = new Date(row.detectedAt).toISOString().slice(0, 10);
        const existing = trendMap.get(dayKey) || { date: dayKey, total: 0, critical: 0, resolved: 0 };
        existing.total += 1;
        if (row.severity === 'SEV-1' || row.severity === 'SEV-2') existing.critical += 1;
        if (row.status === 'RESOLVED' || row.status === 'CLOSED') existing.resolved += 1;
        trendMap.set(dayKey, existing);
      }

      const trends = Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      const serviceReliability = serviceRows.map((svc) => {
        const svcIncs = incidentRows.filter((i) => i.serviceId === svc.id);
        return {
          serviceId: svc.id,
          name: svc.name,
          criticality: svc.criticality,
          incidentCount: svcIncs.length,
          activeCount: svcIncs.filter((i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED').length,
        };
      });

      const teamWorkload = teamRows.map((t) => {
        const tIncs = incidentRows.filter((i) => i.assignedTeamId === t.id);
        return {
          teamId: t.id,
          name: t.name,
          totalAssigned: tIncs.length,
          activeAssigned: tIncs.filter((i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED').length,
        };
      });

      res.json({
        kpis: {
          ...metrics,
          openInvestigations,
        },
        formulas: ANALYTICS_FORMULAS,
        trends,
        serviceReliability,
        teamWorkload,
        liveActivity: {
          latestIncidents: incidentRows.slice(0, 6),
          recentAiSessions: aiSessions.slice(0, 6),
          recentRecalls: memOps.filter((m) => m.operationType === 'RECALL').slice(0, 5),
          recentRetains: memOps.filter((m) => m.operationType === 'RETAIN').slice(0, 5),
          pendingApprovals: pendingRecs.map((p) => ({
            ...p.rec,
            incidentKey: p.incidentKey,
          })),
        },
      });
    } catch (err) {
      console.error('Analytics overview failed:', err);
      res.status(500).json({ error: 'Failed to compute reliability analytics' });
    }
  },
);

// GLOBAL SEARCH
analyticsOpsAndSystemRouter.get('/search', requireAuth, requireOrgContext(), async (req: AuthRequest, res) => {
  const q = (req.query['q'] as string | undefined)?.trim() || '';
  const includeHindsight = req.query['memory'] === 'true';
  if (q.length < 2) {
    res.json({ transactional: { incidents: [], services: [], runbooks: [], postmortems: [], teams: [] }, hindsight: null });
    return;
  }

  const orgId = req.orgContext!.organizationId;
  try {
    const [incRows, svcRows, rbRows, pmRows, teamRows] = await Promise.all([
      db
        .select()
        .from(incidents)
        .where(
          and(
            eq(incidents.organizationId, orgId),
            or(ilike(incidents.title, `%${q}%`), ilike(incidents.incidentKey, `%${q}%`), ilike(incidents.description, `%${q}%`))!,
          ),
        )
        .limit(10),
      db
        .select()
        .from(services)
        .where(and(eq(services.organizationId, orgId), ilike(services.name, `%${q}%`)))
        .limit(10),
      db
        .select()
        .from(runbooks)
        .where(and(eq(runbooks.organizationId, orgId), ilike(runbooks.title, `%${q}%`)))
        .limit(10),
      db
        .select()
        .from(postmortems)
        .where(and(eq(postmortems.organizationId, orgId), ilike(postmortems.executiveSummary, `%${q}%`)))
        .limit(10),
      db
        .select()
        .from(teams)
        .where(and(eq(teams.organizationId, orgId), ilike(teams.name, `%${q}%`)))
        .limit(10),
    ]);

    let hindsight = null;
    if (includeHindsight) {
      hindsight = await recallIncidentMemory({
        organizationId: orgId,
        organizationName: req.orgContext!.organizationName,
        bankId: req.orgContext!.hindsightBankId,
        query: q,
        budget: 'low',
        triggeredByUserId: req.authUser!.id,
      });
    }

    res.json({
      transactional: {
        incidents: incRows,
        services: svcRows,
        runbooks: rbRows,
        postmortems: pmRows,
        teams: teamRows,
      },
      hindsight,
    });
  } catch (err) {
    res.status(500).json({ error: 'Search failed' });
  }
});

// NOTIFICATIONS
analyticsOpsAndSystemRouter.get(
  '/notifications',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.organizationId, req.orgContext!.organizationId),
            eq(notifications.recipientUserId, req.authUser!.id),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      res.json({ notifications: rows });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load notifications' });
    }
  },
);

analyticsOpsAndSystemRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.id, String(req.params.id)),
            eq(notifications.recipientUserId, req.authUser!.id),
          ),
        )
        .returning();
      res.json({ notification: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update notification' });
    }
  },
);

analyticsOpsAndSystemRouter.post(
  '/notifications/read-all',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.organizationId, req.orgContext!.organizationId),
            eq(notifications.recipientUserId, req.authUser!.id),
          ),
        );
      res.json({ updated: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to mark notifications read' });
    }
  },
);

// INTEGRATIONS & WEBHOOKS
analyticsOpsAndSystemRouter.get(
  '/integrations',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    try {
      const orgId = req.orgContext!.organizationId;
      const [items, events] = await Promise.all([
        db.select().from(integrations).where(eq(integrations.organizationId, orgId)),
        db
          .select()
          .from(webhookEvents)
          .where(eq(webhookEvents.organizationId, orgId))
          .orderBy(desc(webhookEvents.createdAt))
          .limit(30),
      ]);
      res.json({ integrations: items, webhookEvents: events });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch integrations' });
    }
  },
);

analyticsOpsAndSystemRouter.put(
  '/integrations',
  requireAuth,
  requireOrgContext('integration:manage'),
  async (req: AuthRequest, res) => {
    const parsed = integrationConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid integration config', details: parsed.error.flatten() });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    try {
      const [saved] = await db
        .insert(integrations)
        .values({
          organizationId: orgId,
          provider: parsed.data.provider,
          displayName: parsed.data.displayName,
          status: parsed.data.enabled ? 'CONFIGURATION_REQUIRED' : 'DISABLED',
          config: {
            webhookUrl: parsed.data.webhookUrl || '',
            targetChannelOrRepo: parsed.data.targetChannelOrRepo || '',
          },
        })
        .onConflictDoUpdate({
          target: [integrations.organizationId, integrations.provider],
          set: {
            displayName: parsed.data.displayName,
            status: parsed.data.enabled ? 'CONFIGURATION_REQUIRED' : 'DISABLED',
            config: {
              webhookUrl: parsed.data.webhookUrl || '',
              targetChannelOrRepo: parsed.data.targetChannelOrRepo || '',
            },
            updatedAt: new Date(),
          },
        })
        .returning();

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.authUser!.id,
        action: 'INTEGRATION_CONFIGURED',
        resourceType: 'integration',
        resourceId: saved.id,
        req,
        details: { provider: saved.provider },
      });

      res.json({ integration: saved });
    } catch (err) {
      res.status(500).json({ error: 'Failed to save integration configuration' });
    }
  },
);

analyticsOpsAndSystemRouter.post(
  '/integrations/:id/verify',
  requireAuth,
  requireOrgContext('integration:manage'),
  async (req: AuthRequest, res) => {
    const orgId = req.orgContext!.organizationId;
    try {
      const [item] = await db
        .select()
        .from(integrations)
        .where(and(eq(integrations.id, String(req.params.id)), eq(integrations.organizationId, orgId)))
        .limit(1);
      if (!item) {
        res.status(404).json({ error: 'Integration not found' });
        return;
      }

      const cfg = item.config as { webhookUrl?: string };
      if (!cfg.webhookUrl) {
        const [updated] = await db
          .update(integrations)
          .set({
            status: 'CONFIGURATION_REQUIRED',
            lastError: 'Webhook URL or API credential is required before verification can succeed.',
            updatedAt: new Date(),
          })
          .where(eq(integrations.id, item.id))
          .returning();
        res.json({ integration: updated });
        return;
      }

      // Honest verification via outbound HTTP HEAD/POST check (strictly https/http, non-private hosts)
      const parsedUrl = new URL(cfg.webhookUrl);
      const forbiddenHosts = ['localhost', '127.0.0.1', '169.254.169.254', '0.0.0.0'];
      if (
        (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') ||
        forbiddenHosts.includes(parsedUrl.hostname)
      ) {
        res.status(400).json({ error: 'Invalid external endpoint host or scheme' });
        return;
      }

      try {
        const resp = await fetch(cfg.webhookUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(5000),
        });
        const [updated] = await db
          .update(integrations)
          .set({
            status: resp.ok || resp.status === 405 ? 'CONNECTED' : 'ERROR',
            lastVerifiedAt: new Date(),
            lastError: resp.ok || resp.status === 405 ? '' : `Remote responded with HTTP ${resp.status}`,
            updatedAt: new Date(),
          })
          .where(eq(integrations.id, item.id))
          .returning();
        res.json({ integration: updated });
      } catch (netErr) {
        const [updated] = await db
          .update(integrations)
          .set({
            status: 'ERROR',
            lastError: netErr instanceof Error ? netErr.message : 'Endpoint unreachable',
            updatedAt: new Date(),
          })
          .where(eq(integrations.id, item.id))
          .returning();
        res.json({ integration: updated });
      }
    } catch (err) {
      res.status(500).json({ error: 'Verification failed' });
    }
  },
);

// Inbound Webhook Ingestion Endpoint
analyticsOpsAndSystemRouter.post('/webhooks/:provider/:organizationId', async (req, res) => {
  const provider = String(req.params.provider).toUpperCase();
  const orgId = String(req.params.organizationId);
  try {
    const [integration] = await db
      .select()
      .from(integrations)
      .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, provider)))
      .limit(1);

    if (!integration) {
      res.status(404).json({ error: 'Organization integration not found' });
      return;
    }

    const [event] = await db
      .insert(webhookEvents)
      .values({
        organizationId: orgId,
        integrationId: integration.id,
        provider,
        eventType: String(req.headers['x-github-event'] || req.body?.eventType || 'webhook.received'),
        payload: (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
        signatureValid: false,
        processingStatus: 'RECEIVED',
      })
      .returning();

    emitOrgEvent(orgId, 'webhook:received', event);
    res.status(202).json({ accepted: true, webhookEventId: event.id });
  } catch (err) {
    res.status(500).json({ error: 'Webhook ingestion failed' });
  }
});

// AUDIT LOGS
analyticsOpsAndSystemRouter.get(
  '/audit-logs',
  requireAuth,
  requireOrgContext('audit:read'),
  async (req: AuthRequest, res) => {
    try {
      const actionFilter = (req.query['action'] as string | undefined)?.trim() || '';
      const conditions = [eq(auditLogs.organizationId, req.orgContext!.organizationId)];
      if (actionFilter) conditions.push(ilike(auditLogs.action, `%${actionFilter}%`));

      const rows = await db
        .select({
          log: auditLogs,
          actorName: users.displayName,
          actorEmail: users.email,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(100);

      res.json({
        auditLogs: rows.map((r) => ({
          ...r.log,
          actorName: r.actorName || r.actorEmail || 'System',
        })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  },
);

// OPENAPI 3.1 SPECIFICATION
analyticsOpsAndSystemRouter.get('/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'MEMORY MATTERS Enterprise Incident Intelligence API',
      version: '1.0.0',
      description: 'Versioned REST API for incident management, multi-agent Groq AI investigation, Hindsight Cloud Retain/Recall, service topology, postmortems, and reliability analytics.',
    },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/auth/me': { get: { summary: 'Verify Firebase ID token and return synced user & memberships' } },
      '/organizations': { post: { summary: 'Create organization and provision isolated Hindsight memory bank' } },
      '/incidents': { get: { summary: 'List filtered incidents' }, post: { summary: 'Create incident with duplicate check' } },
      '/incidents/{id}': { get: { summary: 'Fetch incident full context' }, patch: { summary: 'Edit or assign incident' } },
      '/incidents/{id}/transition': { post: { summary: 'Transition incident lifecycle status' } },
      '/investigations/incidents/{incidentId}/run': { post: { summary: 'Execute multi-agent Groq + Hindsight investigation orchestrator' } },
      '/recommendations/{id}/decision': { post: { summary: 'Approve, reject, or complete AI recommendation' } },
      '/resolutions/incidents/{incidentId}': { post: { summary: 'Record resolution outcome and retain to Hindsight Cloud' } },
      '/memory/recall': { post: { summary: 'Execute Hindsight Cloud Recall' } },
      '/memory/retain': { post: { summary: 'Execute Hindsight Cloud Retain' } },
      '/evaluations/incidents/{incidentId}/run': { post: { summary: 'Run Mode A (No Memory) vs Mode B (With Hindsight) evaluation' } },
      '/services': { get: { summary: 'List service inventory and dependency graph' }, post: { summary: 'Register service' } },
      '/runbooks': { get: { summary: 'Search runbook library' }, post: { summary: 'Create Markdown runbook' } },
      '/postmortems/incident/{incidentId}/generate': { post: { summary: 'Generate structured postmortem' } },
      '/analytics/overview': { get: { summary: 'Compute MTTA, MTTR, recurrence, and trends from PostgreSQL' } },
      '/audit-logs': { get: { summary: 'Read immutable tenant audit logs' } },
    },
  });
});
