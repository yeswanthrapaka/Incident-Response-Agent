import { z } from 'zod';

export const createOrgSchema = z.object({
  name: z.string().min(2, 'Organization name must be at least 2 characters').max(120),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only')
    .optional(),
  groqModel: z.string().min(3).max(120).optional(),
});

export const createServiceSchema = z.object({
  name: z.string().min(2, 'Service name is required').max(120),
  description: z.string().max(2000).optional().default(''),
  environment: z.enum(['production', 'staging', 'development', 'sandbox']).default('production'),
  criticality: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('HIGH'),
  healthStatus: z.enum(['OPERATIONAL', 'DEGRADED', 'OUTAGE', 'UNKNOWN']).default('UNKNOWN'),
  ownerUserId: z.string().uuid().nullable().optional(),
  teamId: z.string().uuid().nullable().optional(),
  repositoryUrl: z.string().url().or(z.literal('')).optional().default(''),
});

export const createDependencySchema = z.object({
  sourceServiceId: z.string().uuid(),
  targetServiceId: z.string().uuid(),
  dependencyType: z.enum(['SYNCHRONOUS_API', 'ASYNC_QUEUE', 'DATABASE', 'CACHE', 'AUTH', 'INFRASTRUCTURE']).default('SYNCHRONOUS_API'),
  criticality: z.enum(['HARD', 'SOFT']).default('HARD'),
});

export const createIncidentSchema = z.object({
  title: z.string().min(5, 'Incident title must be at least 5 characters').max(200),
  description: z.string().min(10, 'Detailed description must be at least 10 characters').max(15000),
  serviceId: z.string().uuid().nullable().optional(),
  environment: z.enum(['production', 'staging', 'development', 'sandbox']).default('production'),
  severity: z.enum(['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4']).default('SEV-2'),
  category: z.string().min(2).max(100).default('API & Gateway'),
  source: z.string().min(2).max(100).default('Manual Report'),
  errorMessage: z.string().max(5000).optional().default(''),
  logs: z.string().max(50000).optional().default(''),
  stackTrace: z.string().max(30000).optional().default(''),
  impactDescription: z.string().max(5000).optional().default(''),
  ownerId: z.string().uuid().nullable().optional(),
  assignedTeamId: z.string().uuid().nullable().optional(),
  attachmentText: z.string().max(20000).optional(),
  attachmentName: z.string().max(200).optional(),
});

export const updateIncidentSchema = z.object({
  title: z.string().min(5).max(200).optional(),
  description: z.string().min(10).max(15000).optional(),
  serviceId: z.string().uuid().nullable().optional(),
  environment: z.enum(['production', 'staging', 'development', 'sandbox']).optional(),
  severity: z.enum(['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4']).optional(),
  category: z.string().min(2).max(100).optional(),
  errorMessage: z.string().max(5000).optional(),
  logs: z.string().max(50000).optional(),
  stackTrace: z.string().max(30000).optional(),
  impactDescription: z.string().max(5000).optional(),
  ownerId: z.string().uuid().nullable().optional(),
  assignedTeamId: z.string().uuid().nullable().optional(),
  isRecurring: z.boolean().optional(),
  duplicateOfId: z.string().uuid().nullable().optional(),
});

export const transitionStatusSchema = z.object({
  status: z.enum(['NEW', 'TRIAGED', 'INVESTIGATING', 'MITIGATING', 'MONITORING', 'RESOLVED', 'CLOSED']),
  note: z.string().max(1000).optional(),
});

export const createCommentSchema = z.object({
  body: z.string().min(1, 'Comment cannot be empty').max(5000),
  isInternal: z.boolean().optional().default(false),
});

export const recordResolutionSchema = z.object({
  recommendationId: z.string().uuid().nullable().optional(),
  summary: z.string().min(10, 'Resolution summary must be at least 10 characters').max(5000),
  stepsExecuted: z.array(z.string().min(1)).default([]),
  outcome: z.enum(['SUCCESSFUL', 'PARTIAL', 'FAILED']),
  failedApproaches: z.array(z.string()).default([]),
  verificationNotes: z.string().max(3000).optional().default(''),
  retainToHindsight: z.boolean().optional().default(true),
});

export const runbookSchema = z.object({
  title: z.string().min(3).max(200),
  category: z.string().min(2).max(100),
  serviceId: z.string().uuid().nullable().optional(),
  contentMarkdown: z.string().min(20, 'Runbook markdown content must be at least 20 characters').max(50000),
});

export const runbookExecutionSchema = z.object({
  incidentId: z.string().uuid().nullable().optional(),
  outcome: z.enum(['SUCCESSFUL', 'FAILED', 'ABORTED']),
  notes: z.string().max(2000).optional().default(''),
  durationMinutes: z.number().int().min(0).max(10000).optional().default(0),
});

export const updatePostmortemSchema = z.object({
  executiveSummary: z.string().max(10000).optional(),
  incidentDescription: z.string().max(10000).optional(),
  impactAssessment: z.string().max(10000).optional(),
  detectionDetails: z.string().max(10000).optional(),
  rootCause: z.string().max(10000).optional(),
  contributingFactors: z.array(z.string()).optional(),
  resolutionProcess: z.string().max(10000).optional(),
  recoveryInformation: z.string().max(10000).optional(),
  whatWentWell: z.array(z.string()).optional(),
  whatWentWrong: z.array(z.string()).optional(),
  lessonsLearned: z.array(z.string()).optional(),
  preventiveActions: z.array(z.string()).optional(),
  followUpTasks: z.array(z.object({ title: z.string(), owner: z.string().optional(), status: z.string().optional() })).optional(),
  status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED']).optional(),
});

export const createTeamSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(1000).optional().default(''),
});

export const inviteMemberSchema = z.object({
  email: z.string().email('Valid email address required'),
  displayName: z.string().min(2).max(120).optional(),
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

export const integrationConfigSchema = z.object({
  provider: z.enum(['GITHUB', 'SLACK', 'JIRA', 'WEBHOOK', 'MONITORING']),
  displayName: z.string().min(2).max(120),
  webhookUrl: z.string().url().or(z.literal('')).optional(),
  targetChannelOrRepo: z.string().max(200).optional(),
  secretHeaderConfigured: z.boolean().optional(),
  enabled: z.boolean().optional().default(true),
});

export const hindsightQuerySchema = z.object({
  query: z.string().min(3, 'Query must be at least 3 characters').max(2000),
  budget: z.enum(['low', 'mid', 'high']).default('mid'),
  tags: z.array(z.string()).optional(),
});
