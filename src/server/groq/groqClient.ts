import Groq from 'groq-sdk';
import type { z } from 'zod';
import { envConfig } from '../config/env.ts';
import { logStructured } from '../observability/logger.ts';

export class GroqConfigurationError extends Error {
  public readonly code = 'GROQ_CONFIGURATION_REQUIRED';
  constructor(message = 'GROQ_API_KEY is not configured in server environment.') {
    super(message);
    this.name = 'GroqConfigurationError';
  }
}

export interface GroqStructuredResult<T> {
  data: T;
  model: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  durationMs: number;
}

export function isGroqConfigured(): boolean {
  return Boolean(envConfig.groqApiKey.trim());
}

function getGroqClient(): Groq {
  if (!isGroqConfigured()) {
    throw new GroqConfigurationError();
  }
  return new Groq({
    apiKey: envConfig.groqApiKey,
    timeout: envConfig.groqTimeoutMs,
    maxRetries: 0, // Managed by our bounded retry helper below
  });
}

export async function runStructuredGroqCompletion<T>(params: {
  model?: string;
  systemPrompt: string;
  userPrompt: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  zodValidator: z.ZodType<T>;
  temperature?: number;
}): Promise<GroqStructuredResult<T>> {
  const client = getGroqClient();
  const model = params.model || envConfig.groqModel || 'openai/gpt-oss-120b';
  const maxAttempts = Math.max(1, envConfig.groqMaxRetries + 1);
  const startedAt = Date.now();

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const completion = await client.chat.completions.create(
        {
          model,
          temperature: params.temperature ?? 0.2,
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: params.schemaName,
              strict: true,
              schema: params.jsonSchema,
            },
          },
        },
        { signal: AbortSignal.timeout(envConfig.groqTimeoutMs) },
      );

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new Error(`Groq model ${model} returned empty content`);
      }

      const parsedJson = JSON.parse(content);
      const validated = params.zodValidator.parse(parsedJson);

      return {
        data: validated,
        model,
        usage: {
          promptTokens: completion.usage?.prompt_tokens ?? 0,
          completionTokens: completion.usage?.completion_tokens ?? 0,
          totalTokens: completion.usage?.total_tokens ?? 0,
        },
        durationMs: Date.now() - startedAt,
      };
    } catch (err) {
      lastError = err;
      logStructured('warn', 'groq.completion_attempt_failed', {
        attempt,
        maxAttempts,
        model,
        schemaName: params.schemaName,
        error: err instanceof Error ? err.message : String(err),
      });

      const status = (err as { status?: number })?.status;
      const isRetryable = status === 429 || (status !== undefined && status >= 500) || (err instanceof Error && err.name === 'AbortError');
      if (!isRetryable || attempt === maxAttempts) {
        break;
      }
      await new Promise((r) => setTimeout(r, Math.min(800 * 2 ** (attempt - 1), 4000)));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Groq structured completion failed');
}
