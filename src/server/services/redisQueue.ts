import Redis from 'ioredis';
import { envConfig } from '../config/env.ts';
import { logStructured } from '../observability/logger.ts';

let redisClient: Redis | null = null;
let redisErrorLogged = false;

export function getRedisClient(): Redis | null {
  if (!envConfig.redisUrl.trim()) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(envConfig.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 500, 2000);
      },
    });
    redisClient.on('error', (err) => {
      if (!redisErrorLogged) {
        redisErrorLogged = true;
        logStructured('warn', 'redis.connection_error', { error: err.message });
      }
    });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<{ healthy: boolean; detail: string }> {
  const client = getRedisClient();
  if (!client) {
    return {
      healthy: false,
      detail: 'REDIS_URL not configured; using in-process background job runner',
    };
  }
  try {
    const pong = await client.ping();
    return {
      healthy: pong === 'PONG',
      detail: `Redis responded ${pong}`,
    };
  } catch (err) {
    return {
      healthy: false,
      detail: err instanceof Error ? err.message : 'Redis ping failed',
    };
  }
}

export interface BackgroundJobRecord {
  id: string;
  type: string;
  organizationId: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  createdAt: string;
  completedAt?: string;
  error?: string;
}

const recentJobs: BackgroundJobRecord[] = [];

export async function enqueueBackgroundJob(
  type: string,
  organizationId: string,
  handler: () => Promise<void>,
): Promise<BackgroundJobRecord> {
  const job: BackgroundJobRecord = {
    id: crypto.randomUUID(),
    type,
    organizationId,
    status: 'QUEUED',
    createdAt: new Date().toISOString(),
  };

  recentJobs.unshift(job);
  if (recentJobs.length > 100) recentJobs.pop();

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.lpush(
        `mm:jobs:${organizationId}`,
        JSON.stringify({ id: job.id, type, createdAt: job.createdAt }),
      );
    } catch (err) {
      logStructured('warn', 'redis.enqueue_fallback', {
        jobId: job.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  queueMicrotask(async () => {
    job.status = 'RUNNING';
    try {
      await handler();
      job.status = 'COMPLETED';
      job.completedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'FAILED';
      job.completedAt = new Date().toISOString();
      job.error = err instanceof Error ? err.message : String(err);
      logStructured('error', 'background_job.failed', {
        jobId: job.id,
        type,
        error: job.error,
      });
    }
  });

  return job;
}

export function getRecentBackgroundJobs(organizationId: string): BackgroundJobRecord[] {
  return recentJobs.filter((j) => j.organizationId === organizationId).slice(0, 20);
}
