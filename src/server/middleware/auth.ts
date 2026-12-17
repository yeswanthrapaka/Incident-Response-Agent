import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, or } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { memberships, organizations, roles, users } from '../../db/schema.ts';
import { ensureRbacSeeded, getPermissionsForRole, hasPermission } from '../services/rbacBootstrap.ts';
import type { PermissionKey, RoleName } from '../../shared/types.ts';

export interface AuthUserContext {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
}

export interface OrgContext {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  hindsightBankId: string;
  groqModel: string;
  roleName: RoleName;
  roleLabel: string;
  teamId: string | null;
  permissions: PermissionKey[];
}

export interface AuthRequest extends Request {
  firebaseToken?: DecodedIdToken;
  authUser?: AuthUserContext;
  orgContext?: OrgContext;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<AuthUserContext> {
  const email = decoded.email || `${decoded.uid}@firebase.local`;
  const displayName = decoded.name || email.split('@')[0] || 'Engineer';
  const photoUrl = decoded.picture || '';
  const emailVerified = Boolean(decoded.email_verified);

  try {
    const [upserted] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        displayName,
        photoUrl,
        emailVerified,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          photoUrl,
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Activate any pending email invitations matching this user's email
    await db
      .update(memberships)
      .set({ userId: upserted.id, status: 'ACTIVE', updatedAt: new Date() })
      .where(
        and(
          eq(memberships.invitedEmail, email.toLowerCase()),
          eq(memberships.status, 'INVITED'),
        ),
      );

    return {
      id: upserted.id,
      uid: upserted.uid,
      email: upserted.email,
      displayName: upserted.displayName,
      photoUrl: upserted.photoUrl,
      emailVerified: upserted.emailVerified,
    };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Authentication persistence failed. Please try again later.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing Bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    await ensureRbacSeeded();
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseToken = decoded;
    req.authUser = await syncFirebaseUser(decoded);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired authentication token' });
  }
};

export const requireOrgContext = (requiredPermission?: PermissionKey) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized: Authentication required' });
      return;
    }

    const requestedOrgId =
      (req.headers['x-organization-id'] as string | undefined)?.trim() ||
      (req.query['organizationId'] as string | undefined)?.trim() ||
      '';

    try {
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
              eq(memberships.userId, req.authUser.id),
              eq(memberships.invitedEmail, req.authUser.email.toLowerCase()),
            ),
            eq(memberships.status, 'ACTIVE'),
          ),
        );

      if (userMemberships.length === 0) {
        res.status(403).json({
          error: 'Organization onboarding required',
          code: 'NO_ORGANIZATION_MEMBERSHIP',
        });
        return;
      }

      const activeMembership = requestedOrgId
        ? userMemberships.find((m) => m.organizationId === requestedOrgId)
        : userMemberships[0];

      if (!activeMembership) {
        res.status(403).json({
          error: 'Forbidden: You do not belong to the requested organization',
          code: 'TENANT_ACCESS_DENIED',
        });
        return;
      }

      const permissions = getPermissionsForRole(activeMembership.roleName);
      if (requiredPermission && !hasPermission(permissions, requiredPermission)) {
        res.status(403).json({
          error: `Forbidden: Role ${activeMembership.roleLabel} lacks permission '${requiredPermission}'`,
          code: 'INSUFFICIENT_PERMISSION',
        });
        return;
      }

      req.orgContext = {
        organizationId: activeMembership.organizationId,
        organizationName: activeMembership.organizationName,
        organizationSlug: activeMembership.organizationSlug,
        hindsightBankId: activeMembership.hindsightBankId,
        groqModel: activeMembership.groqModel,
        roleName: activeMembership.roleName as RoleName,
        roleLabel: activeMembership.roleLabel,
        teamId: activeMembership.teamId,
        permissions,
      };

      next();
    } catch (error) {
      console.error('Failed to resolve organization context:', error);
      res.status(500).json({ error: 'Failed to verify organization access' });
    }
  };
};
