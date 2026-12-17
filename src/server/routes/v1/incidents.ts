import { Router } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  aiAnalysisSessions,
  incidentAttachments,
  incidentComments,
  incidentEvents,
  incidents,
  memoryOperations,
  postmortems,
  recommendations,
  resolutions,
  rootCauseAnalyses,
  services,
  teams,
  users,
} from '../../../db/schema.ts';
import {
  createCommentSchema,
  createIncidentSchema,
  transitionStatusSchema,
  updateIncidentSchema,
} from '../../../shared/schemas.ts';
import { computeTextSimilarityScore, isValidStatusTransition } from '../../../shared/analyticsMath.ts';
import type { IncidentStatus } from '../../../shared/types.ts';
import { recordAuditLog } from '../../middleware/audit.ts';
import { requireAuth, requireOrgContext, type AuthRequest } from '../../middleware/auth.ts';
import { notifyOrganizationMembers } from '../../services/notificationService.ts';
import { emitOrgEvent } from '../../websocket/socketServer.ts';

export const incidentsRouter = Router();

// GET /api/v1/incidents
incidentsRouter.get('/incidents', requireAuth, requireOrgContext(), async (req: AuthRequest, res) => {
  try {
    const orgId = req.orgContext!.organizationId;
    const q = (req.query['q'] as string | undefined)?.trim() || '';
    const status = (req.query['status'] as string | undefined)?.trim() || '';
    const severity = (req.query['severity'] as string | undefined)?.trim() || '';
    const serviceId = (req.query['serviceId'] as string | undefined)?.trim() || '';
    const teamId = (req.query['teamId'] as string | undefined)?.trim() || '';
    const environment = (req.query['environment'] as string | undefined)?.trim() || '';
    const category = (req.query['category'] as string | undefined)?.trim() || '';
    const limit = Math.min(Number(req.query['limit'] || 50), 100);
    const offset = Math.max(Number(req.query['offset'] || 0), 0);

    const conditions = [eq(incidents.organizationId, orgId)];
    if (status) conditions.push(eq(incidents.status, status));
    if (severity) conditions.push(eq(incidents.severity, severity));
    if (serviceId) conditions.push(eq(incidents.serviceId, serviceId));
    if (teamId) conditions.push(eq(incidents.assignedTeamId, teamId));
    if (environment) conditions.push(eq(incidents.environment, environment));
    if (category) conditions.push(eq(incidents.category, category));
    if (q) {
      conditions.push(
        or(
          ilike(incidents.title, `%${q}%`),
          ilike(incidents.incidentKey, `%${q}%`),
          ilike(incidents.description, `%${q}%`),
          ilike(incidents.errorMessage, `%${q}%`),
        )!,
      );
    }

    const rows = await db
      .select({
        incident: incidents,
        serviceName: services.name,
        teamName: teams.name,
        ownerName: users.displayName,
        ownerEmail: users.email,
      })
      .from(incidents)
      .leftJoin(services, eq(incidents.serviceId, services.id))
      .leftJoin(teams, eq(incidents.assignedTeamId, teams.id))
      .leftJoin(users, eq(incidents.ownerId, users.id))
      .where(and(...conditions))
      .orderBy(desc(incidents.createdAt))
      .limit(limit)
      .offset(offset);

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(incidents)
      .where(and(...conditions));

    res.json({
      incidents: rows.map((r) => ({
        ...r.incident,
        serviceName: r.serviceName,
        teamName: r.teamName,
        ownerName: r.ownerName || r.ownerEmail || null,
      })),
      total: count,
      limit,
      offset,
    });
  } catch (err) {
    console.error('List incidents failed:', err);
    res.status(500).json({ error: 'Failed to load incidents' });
  }
});

// POST /api/v1/incidents
incidentsRouter.post(
  '/incidents',
  requireAuth,
  requireOrgContext('incident:create'),
  async (req: AuthRequest, res) => {
    const parsed = createIncidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    try {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(incidents)
        .where(eq(incidents.organizationId, orgId));

      const incidentKey = `INC-${String(count + 1001)}`;

      // Check for potential duplicate incidents in the org
      const recentRows = await db
        .select({
          id: incidents.id,
          incidentKey: incidents.incidentKey,
          title: incidents.title,
          description: incidents.description,
        })
        .from(incidents)
        .where(eq(incidents.organizationId, orgId))
        .orderBy(desc(incidents.createdAt))
        .limit(25);

      const potentialDuplicates = recentRows
        .map((r) => ({
          id: r.id,
          incidentKey: r.incidentKey,
          title: r.title,
          similarity: computeTextSimilarityScore(
            `${parsed.data.title} ${parsed.data.errorMessage}`,
            `${r.title} ${r.description}`,
          ),
        }))
        .filter((d) => d.similarity >= 0.4)
        .sort((a, b) => b.similarity - a.similarity);

      const [created] = await db
        .insert(incidents)
        .values({
          organizationId: orgId,
          incidentKey,
          title: parsed.data.title,
          description: parsed.data.description,
          serviceId: parsed.data.serviceId ?? null,
          environment: parsed.data.environment,
          severity: parsed.data.severity,
          status: 'NEW',
          category: parsed.data.category,
          source: parsed.data.source,
          errorMessage: parsed.data.errorMessage,
          logs: parsed.data.logs,
          stackTrace: parsed.data.stackTrace,
          impactDescription: parsed.data.impactDescription,
          reporterId: req.authUser!.id,
          ownerId: parsed.data.ownerId ?? req.authUser!.id,
          assignedTeamId: parsed.data.assignedTeamId ?? null,
          isRecurring: potentialDuplicates.length > 0,
        })
        .returning();

      if (parsed.data.attachmentText && parsed.data.attachmentName) {
        await db.insert(incidentAttachments).values({
          organizationId: orgId,
          incidentId: created.id,
          uploadedByUserId: req.authUser!.id,
          fileName: parsed.data.attachmentName,
          mimeType: 'text/plain',
          sizeBytes: Buffer.byteLength(parsed.data.attachmentText, 'utf8'),
          contentText: parsed.data.attachmentText,
        });
      }

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId: created.id,
        actorUserId: req.authUser!.id,
        eventType: 'INCIDENT_CREATED',
        summary: `Incident ${created.incidentKey} reported with severity ${created.severity}`,
        metadata: {
          severity: created.severity,
          environment: created.environment,
          potentialDuplicates,
        },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.authUser!.id,
        action: 'INCIDENT_CREATED',
        resourceType: 'incident',
        resourceId: created.id,
        req,
        details: { incidentKey: created.incidentKey, severity: created.severity },
      });

      emitOrgEvent(orgId, 'incident:created', created);

      notifyOrganizationMembers({
        organizationId: orgId,
        incidentId: created.id,
        type: 'INCIDENT_CREATED',
        title: `${created.incidentKey} · ${created.severity}`,
        message: created.title,
        excludeUserId: req.authUser!.id,
      });

      res.status(201).json({
        incident: created,
        potentialDuplicates,
      });
    } catch (err) {
      console.error('Create incident failed:', err);
      res.status(500).json({ error: 'Failed to create incident' });
    }
  },
);

// GET /api/v1/incidents/:id
incidentsRouter.get('/incidents/:id', requireAuth, requireOrgContext(), async (req: AuthRequest, res) => {
  try {
    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.id);

    const [incident] = await db
      .select()
      .from(incidents)
      .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
      .limit(1);

    if (!incident) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const [
      serviceRow,
      teamRow,
      ownerRow,
      reporterRow,
      events,
      comments,
      attachments,
      sessions,
      rcas,
      recs,
      resList,
      memOps,
      pmRows,
      allOrgIncidents,
    ] = await Promise.all([
      incident.serviceId
        ? db.select().from(services).where(eq(services.id, incident.serviceId)).limit(1)
        : Promise.resolve([]),
      incident.assignedTeamId
        ? db.select().from(teams).where(eq(teams.id, incident.assignedTeamId)).limit(1)
        : Promise.resolve([]),
      incident.ownerId
        ? db.select().from(users).where(eq(users.id, incident.ownerId)).limit(1)
        : Promise.resolve([]),
      db.select().from(users).where(eq(users.id, incident.reporterId)).limit(1),
      db
        .select()
        .from(incidentEvents)
        .where(eq(incidentEvents.incidentId, incidentId))
        .orderBy(desc(incidentEvents.createdAt)),
      db
        .select({
          comment: incidentComments,
          authorName: users.displayName,
          authorEmail: users.email,
        })
        .from(incidentComments)
        .innerJoin(users, eq(incidentComments.authorUserId, users.id))
        .where(eq(incidentComments.incidentId, incidentId))
        .orderBy(desc(incidentComments.createdAt)),
      db
        .select()
        .from(incidentAttachments)
        .where(eq(incidentAttachments.incidentId, incidentId)),
      db
        .select()
        .from(aiAnalysisSessions)
        .where(eq(aiAnalysisSessions.incidentId, incidentId))
        .orderBy(desc(aiAnalysisSessions.createdAt)),
      db
        .select()
        .from(rootCauseAnalyses)
        .where(eq(rootCauseAnalyses.incidentId, incidentId))
        .orderBy(rootCauseAnalyses.rank),
      db
        .select()
        .from(recommendations)
        .where(eq(recommendations.incidentId, incidentId))
        .orderBy(desc(recommendations.createdAt)),
      db
        .select()
        .from(resolutions)
        .where(eq(resolutions.incidentId, incidentId))
        .orderBy(desc(resolutions.createdAt)),
      db
        .select()
        .from(memoryOperations)
        .where(eq(memoryOperations.incidentId, incidentId))
        .orderBy(desc(memoryOperations.createdAt)),
      db.select().from(postmortems).where(eq(postmortems.incidentId, incidentId)).limit(1),
      db
        .select({
          id: incidents.id,
          incidentKey: incidents.incidentKey,
          title: incidents.title,
          status: incidents.status,
          severity: incidents.severity,
          description: incidents.description,
        })
        .from(incidents)
        .where(eq(incidents.organizationId, orgId))
        .limit(30),
    ]);

    const similarIncidents = allOrgIncidents
      .filter((other) => other.id !== incident.id)
      .map((other) => ({
        id: other.id,
        incidentKey: other.incidentKey,
        title: other.title,
        status: other.status,
        severity: other.severity,
        similarity: computeTextSimilarityScore(
          `${incident.title} ${incident.description}`,
          `${other.title} ${other.description}`,
        ),
      }))
      .filter((s) => s.similarity >= 0.15)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5);

    res.json({
      incident,
      service: serviceRow[0] ?? null,
      assignedTeam: teamRow[0] ?? null,
      owner: ownerRow[0] ?? null,
      reporter: reporterRow[0] ?? null,
      events,
      comments: comments.map((c) => ({
        ...c.comment,
        authorName: c.authorName || c.authorEmail,
      })),
      attachments,
      aiSessions: sessions,
      rootCauseAnalyses: rcas,
      recommendations: recs,
      resolutions: resList,
      memoryOperations: memOps,
      postmortem: pmRows[0] ?? null,
      similarIncidents,
    });
  } catch (err) {
    console.error('Get incident detail failed:', err);
    res.status(500).json({ error: 'Failed to load incident details' });
  }
});

// PATCH /api/v1/incidents/:id
incidentsRouter.patch(
  '/incidents/:id',
  requireAuth,
  requireOrgContext('incident:edit'),
  async (req: AuthRequest, res) => {
    const parsed = updateIncidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.id);

    try {
      const [existing] = await db
        .select()
        .from(incidents)
        .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Incident not found' });
        return;
      }

      const [updated] = await db
        .update(incidents)
        .set({
          ...parsed.data,
          updatedAt: new Date(),
        })
        .where(eq(incidents.id, incidentId))
        .returning();

      const changesSummary: string[] = [];
      if (parsed.data.severity && parsed.data.severity !== existing.severity) {
        changesSummary.push(`Severity changed ${existing.severity} -> ${parsed.data.severity}`);
        notifyOrganizationMembers({
          organizationId: orgId,
          incidentId,
          type: 'SEVERITY_ESCALATED',
          title: `${existing.incidentKey} severity updated to ${parsed.data.severity}`,
          message: existing.title,
          excludeUserId: req.authUser!.id,
        });
      }
      if (parsed.data.ownerId && parsed.data.ownerId !== existing.ownerId) {
        changesSummary.push('Incident owner reassigned');
        notifyOrganizationMembers({
          organizationId: orgId,
          incidentId,
          type: 'INCIDENT_ASSIGNED',
          title: `Assigned to ${existing.incidentKey}`,
          message: existing.title,
          targetUserIds: [parsed.data.ownerId],
        });
      }

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId,
        actorUserId: req.authUser!.id,
        eventType: 'INCIDENT_UPDATED',
        summary: changesSummary.join('; ') || 'Incident fields updated',
        metadata: parsed.data,
      });

      emitOrgEvent(orgId, 'incident:updated', updated);
      res.json({ incident: updated });
    } catch (err) {
      console.error('Update incident failed:', err);
      res.status(500).json({ error: 'Failed to update incident' });
    }
  },
);

// POST /api/v1/incidents/:id/transition
incidentsRouter.post(
  '/incidents/:id/transition',
  requireAuth,
  requireOrgContext('incident:edit'),
  async (req: AuthRequest, res) => {
    const parsed = transitionStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status transition payload' });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.id);

    if (
      parsed.data.status === 'CLOSED' &&
      !req.orgContext!.permissions.includes('incident:close')
    ) {
      res.status(403).json({ error: 'Closing an incident requires closure approval permission' });
      return;
    }

    try {
      const [existing] = await db
        .select()
        .from(incidents)
        .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Incident not found' });
        return;
      }

      const fromStatus = existing.status as IncidentStatus;
      const toStatus = parsed.data.status;

      if (!isValidStatusTransition(fromStatus, toStatus)) {
        res.status(400).json({
          error: `Invalid lifecycle transition from ${fromStatus} to ${toStatus}`,
        });
        return;
      }

      const now = new Date();
      const timestamps: Record<string, unknown> = {};
      if (toStatus === 'TRIAGED' && !existing.acknowledgedAt) timestamps.acknowledgedAt = now;
      if (toStatus === 'INVESTIGATING' && !existing.acknowledgedAt) timestamps.acknowledgedAt = now;
      if (toStatus === 'MITIGATING' && !existing.mitigatedAt) timestamps.mitigatedAt = now;
      if (toStatus === 'RESOLVED') {
        timestamps.resolvedAt = now;
        if (!existing.acknowledgedAt) timestamps.acknowledgedAt = now;
      }
      if (toStatus === 'CLOSED') {
        timestamps.closedAt = now;
        timestamps.closedApprovedById = req.authUser!.id;
        if (!existing.resolvedAt) timestamps.resolvedAt = now;
      }

      const [updated] = await db
        .update(incidents)
        .set({
          status: toStatus,
          ...timestamps,
          updatedAt: now,
        })
        .where(eq(incidents.id, incidentId))
        .returning();

      const isReopen =
        (fromStatus === 'RESOLVED' || fromStatus === 'CLOSED') && toStatus === 'INVESTIGATING';

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId,
        actorUserId: req.authUser!.id,
        eventType: isReopen ? 'INCIDENT_REOPENED' : 'STATUS_TRANSITION',
        summary: `${isReopen ? 'Reopened' : 'Transitioned'} status: ${fromStatus} -> ${toStatus}${parsed.data.note ? ` (${parsed.data.note})` : ''}`,
        metadata: { fromStatus, toStatus, note: parsed.data.note },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.authUser!.id,
        action: isReopen ? 'INCIDENT_REOPENED' : 'INCIDENT_STATUS_CHANGED',
        resourceType: 'incident',
        resourceId: incidentId,
        req,
        details: { fromStatus, toStatus },
      });

      emitOrgEvent(orgId, 'incident:status', updated);
      res.json({ incident: updated });
    } catch (err) {
      console.error('Status transition failed:', err);
      res.status(500).json({ error: 'Failed to transition incident status' });
    }
  },
);

// POST /api/v1/incidents/:id/comments
incidentsRouter.post(
  '/incidents/:id/comments',
  requireAuth,
  requireOrgContext(),
  async (req: AuthRequest, res) => {
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Comment cannot be empty' });
      return;
    }

    const orgId = req.orgContext!.organizationId;
    const incidentId = String(req.params.id);

    try {
      const [existing] = await db
        .select({ id: incidents.id })
        .from(incidents)
        .where(and(eq(incidents.id, incidentId), eq(incidents.organizationId, orgId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Incident not found' });
        return;
      }

      const [comment] = await db
        .insert(incidentComments)
        .values({
          organizationId: orgId,
          incidentId,
          authorUserId: req.authUser!.id,
          body: parsed.data.body,
          isInternal: parsed.data.isInternal,
        })
        .returning();

      await db.insert(incidentEvents).values({
        organizationId: orgId,
        incidentId,
        actorUserId: req.authUser!.id,
        eventType: 'COMMENT_ADDED',
        summary: 'Engineering note added to incident thread',
        metadata: { commentId: comment.id },
      });

      emitOrgEvent(orgId, 'incident:comment', {
        ...comment,
        authorName: req.authUser!.displayName || req.authUser!.email,
      });

      res.status(201).json({
        comment: {
          ...comment,
          authorName: req.authUser!.displayName || req.authUser!.email,
        },
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to add comment' });
    }
  },
);
