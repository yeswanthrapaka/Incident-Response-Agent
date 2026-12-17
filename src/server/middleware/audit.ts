import { db } from '../../db/index.ts';
import { auditLogs } from '../../db/schema.ts';
import type { AuthRequest } from './auth.ts';

export async function recordAuditLog(params: {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string;
  req?: AuthRequest;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const ipAddress =
      (params.req?.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      params.req?.ip ||
      '';
    const userAgent = (params.req?.headers['user-agent'] as string | undefined) || '';

    await db.insert(auditLogs).values({
      organizationId: params.organizationId,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? '',
      ipAddress,
      userAgent,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}
