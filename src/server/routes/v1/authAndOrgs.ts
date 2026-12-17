import { Router } from 'express';
import { and, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../db/index.ts';
import {
  integrations,
  memberships,
  organizations,
  roles,
  teams,
  users,
} from '../../../db/schema.ts';
import { createOrgSchema, createTeamSchema, inviteMemberSchema } from '../../../shared/schemas.ts';
import { GROQ_SUPPORTED_MODELS, ROLE_DEFINITIONS } from '../../../shared/constants.ts';
import { deriveOrganizationBankId, ensureOrganizationBank } from '../../hindsight/hindsightService.ts';
import { recordAuditLog } from '../../middleware/audit.ts';
import { requireAuth, requireOrgContext, type AuthRequest } from '../../middleware/auth.ts';
import { getPermissionsForRole } from '../../services/rbacBootstrap.ts';

export const authAndOrgsRouter = Router();

// GET /api/v1/auth/me
authAndOrgsRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const [dbUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);

    const userMemberships = await db
      .select({
        membershipId: memberships.id,
        organizationId: organizations.id,
        organizationName: organizations.name,
        organizationSlug: organizations.slug,
        hindsightBankId: organizations.hindsightBankId,
        groqModel: organizations.groqModel,
        roleName: roles.name,
        roleLabel: roles.label,
        teamId: memberships.teamId,
        status: memberships.status,
      })
      .from(memberships)
      .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
      .innerJoin(roles, eq(memberships.roleId, roles.id))
      .where(
        and(
          or(
            eq(memberships.userId, authUser.id),
            eq(memberships.invitedEmail, authUser.email.toLowerCase()),
          ),
          eq(memberships.status, 'ACTIVE'),
        ),
      );

    const enrichedMemberships = userMemberships.map((m) => ({
      ...m,
      permissions: getPermissionsForRole(m.roleName),
    }));

    res.json({
      user: dbUser,
      memberships: enrichedMemberships,
    });
  } catch (err) {
    console.error('auth/me failed:', err);
    res.status(500).json({ error: 'Failed to load authenticated profile' });
  }
});

// PATCH /api/v1/users/me/preferences
authAndOrgsRouter.patch('/users/me/preferences', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    displayName: z.string().min(1).max(120).optional(),
    notificationPrefs: z
      .object({
        incidentCreated: z.boolean(),
        incidentAssigned: z.boolean(),
        severityEscalated: z.boolean(),
        investigationCompleted: z.boolean(),
        approvalRequired: z.boolean(),
        memoryFailed: z.boolean(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.displayName ? { displayName: parsed.data.displayName } : {}),
        ...(parsed.data.notificationPrefs ? { notificationPrefs: parsed.data.notificationPrefs } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({ user: updated });
  } catch (err) {
    console.error('Update preferences error:', err);
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

// POST /api/v1/organizations
authAndOrgsRouter.post('/organizations', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createOrgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const baseSlug =
    parsed.data.slug ||
    parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'org';
  const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

  try {
    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.name, 'ORGANIZATION_ADMIN'))
      .limit(1);

    if (!adminRole) {
      res.status(500).json({ error: 'RBAC roles not initialized' });
      return;
    }

    const tempId = crypto.randomUUID();
    const bankId = deriveOrganizationBankId(tempId);

    const [createdOrg] = await db
      .insert(organizations)
      .values({
        id: tempId,
        name: parsed.data.name,
        slug: uniqueSlug,
        hindsightBankId: bankId,
        groqModel: parsed.data.groqModel || 'openai/gpt-oss-120b',
      })
      .returning();

    await db.insert(memberships).values({
      organizationId: createdOrg.id,
      userId: req.authUser!.id,
      roleId: adminRole.id,
      status: 'ACTIVE',
    });

    // Provision default integration records in honest CONFIGURATION_REQUIRED state
    const defaultProviders = [
      { provider: 'GITHUB', displayName: 'GitHub Repositories & Actions' },
      { provider: 'SLACK', displayName: 'Slack Incident Channels' },
      { provider: 'JIRA', displayName: 'Jira Issue Tracking' },
      { provider: 'WEBHOOK', displayName: 'Generic Alert Webhooks' },
      { provider: 'MONITORING', displayName: 'Infrastructure Monitoring' },
    ];

    for (const p of defaultProviders) {
      await db.insert(integrations).values({
        organizationId: createdOrg.id,
        provider: p.provider,
        displayName: p.displayName,
        status: 'CONFIGURATION_REQUIRED',
      });
    }

    // Attempt Hindsight bank initialization if configured (non-blocking)
    ensureOrganizationBank(bankId, createdOrg.name).catch(() => {});

    await recordAuditLog({
      organizationId: createdOrg.id,
      actorUserId: req.authUser!.id,
      action: 'ORGANIZATION_CREATED',
      resourceType: 'organization',
      resourceId: createdOrg.id,
      req,
      details: { name: createdOrg.name, slug: createdOrg.slug },
    });

    res.status(201).json({ organization: createdOrg });
  } catch (err) {
    console.error('Create organization failed:', err);
    res.status(500).json({ error: 'Failed to create organization' });
  }
});

// PATCH /api/v1/organizations/current
authAndOrgsRouter.patch(
  '/organizations/current',
  requireAuth,
  requireOrgContext('org:manage'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      groqModel: z
        .enum(GROQ_SUPPORTED_MODELS.map((m) => m.id) as [string, ...string[]])
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization settings', details: parsed.error.flatten() });
      return;
    }

    try {
      const [updated] = await db
        .update(organizations)
        .set({
          ...(parsed.data.name ? { name: parsed.data.name } : {}),
          ...(parsed.data.groqModel ? { groqModel: parsed.data.groqModel } : {}),
          updatedAt: new Date(),
        })
        .where(eq(organizations.id, req.orgContext!.organizationId))
        .returning();

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'ORGANIZATION_UPDATED',
        resourceType: 'organization',
        resourceId: updated.id,
        req,
        details: parsed.data,
      });

      res.json({ organization: updated });
    } catch (err) {
      console.error('Update org failed:', err);
      res.status(500).json({ error: 'Failed to update organization settings' });
    }
  },
);

// TEAMS
authAndOrgsRouter.get('/teams', requireAuth, requireOrgContext(), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(teams)
      .where(eq(teams.organizationId, req.orgContext!.organizationId))
      .orderBy(desc(teams.createdAt));
    res.json({ teams: rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch teams' });
  }
});

authAndOrgsRouter.post(
  '/teams',
  requireAuth,
  requireOrgContext('team:manage'),
  async (req: AuthRequest, res) => {
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    try {
      const [created] = await db
        .insert(teams)
        .values({
          organizationId: req.orgContext!.organizationId,
          name: parsed.data.name,
          description: parsed.data.description,
          leadUserId: req.authUser!.id,
        })
        .returning();

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'TEAM_CREATED',
        resourceType: 'team',
        resourceId: created.id,
        req,
        details: { name: created.name },
      });

      res.status(201).json({ team: created });
    } catch (err) {
      res.status(500).json({ error: 'Failed to create team (name may already exist)' });
    }
  },
);

authAndOrgsRouter.delete(
  '/teams/:id',
  requireAuth,
  requireOrgContext('team:manage'),
  async (req: AuthRequest, res) => {
    try {
      await db
        .delete(teams)
        .where(
          and(
            eq(teams.id, String(req.params.id)),
            eq(teams.organizationId, req.orgContext!.organizationId),
          ),
        );
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete team' });
    }
  },
);

// MEMBERS & RBAC
authAndOrgsRouter.get('/members', requireAuth, requireOrgContext(), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        membershipId: memberships.id,
        status: memberships.status,
        invitedEmail: memberships.invitedEmail,
        teamId: memberships.teamId,
        createdAt: memberships.createdAt,
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        roleName: roles.name,
        roleLabel: roles.label,
      })
      .from(memberships)
      .leftJoin(users, eq(memberships.userId, users.id))
      .innerJoin(roles, eq(memberships.roleId, roles.id))
      .where(eq(memberships.organizationId, req.orgContext!.organizationId))
      .orderBy(desc(memberships.createdAt));

    res.json({ members: rows, roles: ROLE_DEFINITIONS });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list organization members' });
  }
});

authAndOrgsRouter.post(
  '/members/invite',
  requireAuth,
  requireOrgContext('member:invite'),
  async (req: AuthRequest, res) => {
    const parsed = inviteMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    try {
      const normalizedEmail = parsed.data.email.toLowerCase().trim();
      const [roleRow] = await db
        .select()
        .from(roles)
        .where(eq(roles.name, parsed.data.roleName))
        .limit(1);

      if (!roleRow) {
        res.status(400).json({ error: 'Invalid role' });
        return;
      }

      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      const [created] = await db
        .insert(memberships)
        .values({
          organizationId: req.orgContext!.organizationId,
          userId: existingUser?.id ?? null,
          invitedEmail: normalizedEmail,
          roleId: roleRow.id,
          teamId: parsed.data.teamId ?? null,
          status: existingUser ? 'ACTIVE' : 'INVITED',
        })
        .returning();

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'MEMBER_INVITED',
        resourceType: 'membership',
        resourceId: created.id,
        req,
        details: { email: normalizedEmail, roleName: parsed.data.roleName },
      });

      res.status(201).json({ membership: created });
    } catch (err) {
      res.status(500).json({ error: 'Failed to invite member (user may already belong to this organization)' });
    }
  },
);

authAndOrgsRouter.patch(
  '/members/:id/role',
  requireAuth,
  requireOrgContext('org:manage'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      roleName: z.enum([
        'ORGANIZATION_ADMIN',
        'SRE_LEAD',
        'INCIDENT_COMMANDER',
        'DEVOPS_ENGINEER',
        'DEVELOPER',
        'VIEWER',
      ]),
      teamId: z.string().uuid().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed' });
      return;
    }

    try {
      const [roleRow] = await db
        .select()
        .from(roles)
        .where(eq(roles.name, parsed.data.roleName))
        .limit(1);

      if (!roleRow) {
        res.status(400).json({ error: 'Invalid role' });
        return;
      }

      const [updated] = await db
        .update(memberships)
        .set({
          roleId: roleRow.id,
          ...(parsed.data.teamId !== undefined ? { teamId: parsed.data.teamId } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(memberships.id, String(req.params.id)),
            eq(memberships.organizationId, req.orgContext!.organizationId),
          ),
        )
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Membership not found' });
        return;
      }

      await recordAuditLog({
        organizationId: req.orgContext!.organizationId,
        actorUserId: req.authUser!.id,
        action: 'MEMBER_ROLE_UPDATED',
        resourceType: 'membership',
        resourceId: updated.id,
        req,
        details: parsed.data,
      });

      res.json({ membership: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update member role' });
    }
  },
);
