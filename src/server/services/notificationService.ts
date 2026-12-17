import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { memberships, notifications } from '../../db/schema.ts';
import { emitOrgEvent, emitUserEvent } from '../websocket/socketServer.ts';

export async function notifyOrganizationMembers(params: {
  organizationId: string;
  incidentId?: string | null;
  type: string;
  title: string;
  message: string;
  excludeUserId?: string;
  targetUserIds?: string[];
  metadata?: Record<string, unknown>;
}) {
  try {
    let recipientIds = params.targetUserIds;
    if (!recipientIds) {
      const members = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, params.organizationId),
            eq(memberships.status, 'ACTIVE'),
          ),
        );
      recipientIds = members
        .map((m) => m.userId)
        .filter((id): id is string => Boolean(id) && id !== params.excludeUserId);
    }

    for (const recipientUserId of recipientIds) {
      const [created] = await db
        .insert(notifications)
        .values({
          organizationId: params.organizationId,
          recipientUserId,
          incidentId: params.incidentId ?? null,
          type: params.type,
          title: params.title,
          message: params.message,
          metadata: params.metadata ?? {},
        })
        .returning();

      emitUserEvent(recipientUserId, 'notification:new', created);
    }

    emitOrgEvent(params.organizationId, 'activity:updated', {
      type: params.type,
      title: params.title,
      incidentId: params.incidentId ?? null,
    });
  } catch (err) {
    console.error('Failed to dispatch notifications:', err);
  }
}
