import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { memberships, users } from '../../db/schema.ts';
import { logStructured } from '../observability/logger.ts';

let ioInstance: SocketIOServer | null = null;

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.replace('Bearer ', '') as string | undefined);

      if (!token) {
        return next(new Error('Unauthorized: Missing authentication token'));
      }

      const decoded = await adminAuth.verifyIdToken(token);
      const [dbUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, decoded.uid))
        .limit(1);

      if (!dbUser) {
        return next(new Error('Unauthorized: User not registered'));
      }

      const requestedOrgId = socket.handshake.auth?.organizationId as string | undefined;
      if (requestedOrgId) {
        const [membership] = await db
          .select()
          .from(memberships)
          .where(
            and(
              eq(memberships.organizationId, requestedOrgId),
              eq(memberships.userId, dbUser.id),
              eq(memberships.status, 'ACTIVE'),
            ),
          )
          .limit(1);

        if (!membership) {
          return next(new Error('Forbidden: Not an active member of organization'));
        }
        socket.data.organizationId = requestedOrgId;
      }

      socket.data.userId = dbUser.id;
      socket.data.uid = decoded.uid;
      next();
    } catch (err) {
      next(new Error('Unauthorized: Invalid socket token'));
    }
  });

  io.on('connection', (socket) => {
    const orgId = socket.data.organizationId as string | undefined;
    const userId = socket.data.userId as string | undefined;

    if (orgId) {
      socket.join(`org:${orgId}`);
    }
    if (userId) {
      socket.join(`user:${userId}`);
    }

    socket.on('org:join', async (targetOrgId: string) => {
      if (!userId || typeof targetOrgId !== 'string') return;
      const [membership] = await db
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, targetOrgId),
            eq(memberships.userId, userId),
            eq(memberships.status, 'ACTIVE'),
          ),
        )
        .limit(1);
      if (membership) {
        for (const room of socket.rooms) {
          if (room.startsWith('org:')) socket.leave(room);
        }
        socket.join(`org:${targetOrgId}`);
        socket.data.organizationId = targetOrgId;
      }
    });

    logStructured('debug', 'socket.connected', { userId, orgId });
  });

  ioInstance = io;
  return io;
}

export function emitOrgEvent(organizationId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`org:${organizationId}`).emit(event, payload);
}

export function emitUserEvent(userId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}
