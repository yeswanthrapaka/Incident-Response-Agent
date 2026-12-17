import { randomUUID } from 'node:crypto';
import { envConfig } from '../config/env.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export function logStructured(
  level: LogLevel,
  message: string,
  meta: Record<string, unknown> = {},
) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: envConfig.otelServiceName,
    message,
    ...meta,
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export async function withTraceSpan<T>(
  spanName: string,
  attributes: Record<string, unknown>,
  fn: (traceId: string) => Promise<T>,
): Promise<T> {
  const traceId = randomUUID();
  const startedAt = Date.now();
  try {
    const result = await fn(traceId);
    logStructured('info', `span.completed:${spanName}`, {
      traceId,
      durationMs: Date.now() - startedAt,
      ...attributes,
    });
    return result;
  } catch (error) {
    logStructured('error', `span.failed:${spanName}`, {
      traceId,
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      ...attributes,
    });
    throw error;
  }
}
