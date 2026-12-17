import * as dotenv from 'dotenv';
import firebaseConfig from '../../../firebase-applet-config.json';
import type { IntegrationHealthReport } from '../../shared/types.ts';

dotenv.config();

export const envConfig = {
  port: Number(process.env['PORT'] || 3000),
  nodeEnv: process.env['NODE_ENV'] || 'development',
  appUrl: process.env['APP_URL'] || 'http://localhost:3000',
  corsOrigin: process.env['CORS_ORIGIN'] || '',
  groqApiKey: process.env['GROQ_API_KEY'] || '',
  groqModel: process.env['GROQ_MODEL'] || 'openai/gpt-oss-120b',
  groqTimeoutMs: Number(process.env['GROQ_TIMEOUT_MS'] || 45000),
  groqMaxRetries: Number(process.env['GROQ_MAX_RETRIES'] || 2),
  hindsightApiUrl: process.env['HINDSIGHT_API_URL'] || 'https://api.hindsight.vectorize.io',
  hindsightApiKey: process.env['HINDSIGHT_API_KEY'] || '',
  redisUrl: process.env['REDIS_URL'] || '',
  otelServiceName: process.env['OTEL_SERVICE_NAME'] || 'memory-matters-api',
  logLevel: process.env['LOG_LEVEL'] || 'info',
  githubWebhookSecret: process.env['GITHUB_WEBHOOK_SECRET'] || '',
  slackSigningSecret: process.env['SLACK_SIGNING_SECRET'] || '',
};

export function getIntegrationHealthReport(options?: {
  dbHealthy?: boolean;
  dbDetail?: string;
  hindsightHealthy?: boolean;
  hindsightDetail?: string;
  redisHealthy?: boolean;
  redisDetail?: string;
}): IntegrationHealthReport {
  const hasSql = Boolean(process.env['SQL_HOST'] && process.env['SQL_DB_NAME']);
  const hasFirebase = Boolean(firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id');
  const hasGroq = Boolean(envConfig.groqApiKey.trim());
  const hasHindsight = Boolean(envConfig.hindsightApiKey.trim());
  const hasRedis = Boolean(envConfig.redisUrl.trim());

  return {
    postgresql: {
      status: !hasSql
        ? 'CONFIGURATION_REQUIRED'
        : options?.dbHealthy === false
          ? 'ERROR'
          : 'CONNECTED',
      detail:
        options?.dbDetail ||
        (hasSql ? 'Cloud SQL PostgreSQL configured via structured SQL_* parameters' : 'SQL_HOST / SQL_DB_NAME missing'),
    },
    firebaseAuth: {
      status: hasFirebase ? 'CONNECTED' : 'CONFIGURATION_REQUIRED',
      detail: hasFirebase
        ? `Firebase project ${firebaseConfig.projectId} configured`
        : 'Firebase project configuration missing',
    },
    groqAi: {
      status: hasGroq ? 'CONNECTED' : 'CONFIGURATION_REQUIRED',
      model: envConfig.groqModel,
      detail: hasGroq
        ? `Groq API configured with model ${envConfig.groqModel}`
        : 'GROQ_API_KEY not set in server environment',
    },
    hindsightCloud: {
      status: !hasHindsight
        ? 'CONFIGURATION_REQUIRED'
        : options?.hindsightHealthy === false
          ? 'ERROR'
          : 'CONNECTED',
      baseUrl: envConfig.hindsightApiUrl,
      detail:
        options?.hindsightDetail ||
        (hasHindsight
          ? `Hindsight Cloud endpoint configured (${envConfig.hindsightApiUrl})`
          : 'HINDSIGHT_API_KEY not set in server environment'),
    },
    redis: {
      status: !hasRedis
        ? 'CONFIGURATION_REQUIRED'
        : options?.redisHealthy === false
          ? 'ERROR'
          : 'CONNECTED',
      detail:
        options?.redisDetail ||
        (hasRedis
          ? 'Redis connection configured for queues and caching'
          : 'REDIS_URL not set; using in-process background job fallback'),
    },
  };
}
