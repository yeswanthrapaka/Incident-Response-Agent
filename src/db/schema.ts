import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. Organizations (Multi-tenant boundary)
export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    hindsightBankId: text('hindsight_bank_id').notNull().unique(),
    groqModel: text('groq_model').notNull().default('openai/gpt-oss-120b'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('organizations_slug_idx').on(t.slug)],
);

// 2. Users (Synced from Firebase Authentication)
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    emailVerified: boolean('email_verified').notNull().default(false),
    notificationPrefs: jsonb('notification_prefs')
      .$type<{
        incidentCreated: boolean;
        incidentAssigned: boolean;
        severityEscalated: boolean;
        investigationCompleted: boolean;
        approvalRequired: boolean;
        memoryFailed: boolean;
      }>()
      .default({
        incidentCreated: true,
        incidentAssigned: true,
        severityEscalated: true,
        investigationCompleted: true,
        approvalRequired: true,
        memoryFailed: true,
      })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('users_email_idx').on(t.email)],
);

// 3. Roles
export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  label: text('label').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Permissions
export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  description: text('description').notNull().default(''),
});

// Role-Permission Join
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('role_perm_unique_idx').on(t.roleId, t.permissionId)],
);

// 5. Teams
export const teams = pgTable(
  'teams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    leadUserId: uuid('lead_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('teams_org_idx').on(t.organizationId),
    uniqueIndex('teams_org_name_idx').on(t.organizationId, t.name),
  ],
);

// 6. Memberships (Organization + User + Role + Optional Team)
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' }),
    invitedEmail: text('invited_email'),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | INVITED | SUSPENDED
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('memberships_org_idx').on(t.organizationId),
    index('memberships_user_idx').on(t.userId),
    uniqueIndex('memberships_org_user_idx').on(t.organizationId, t.userId),
  ],
);

// 7. Services
export const services = pgTable(
  'services',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
    environment: text('environment').notNull().default('production'),
    criticality: text('criticality').notNull().default('HIGH'),
    healthStatus: text('health_status').notNull().default('UNKNOWN'),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    repositoryUrl: text('repository_url').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('services_org_idx').on(t.organizationId),
    uniqueIndex('services_org_slug_idx').on(t.organizationId, t.slug),
  ],
);

// 8. Service Dependencies
export const serviceDependencies = pgTable(
  'service_dependencies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    sourceServiceId: uuid('source_service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    targetServiceId: uuid('target_service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    dependencyType: text('dependency_type').notNull().default('SYNCHRONOUS_API'),
    criticality: text('criticality').notNull().default('HARD'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('svc_dep_org_idx').on(t.organizationId),
    uniqueIndex('svc_dep_pair_idx').on(t.organizationId, t.sourceServiceId, t.targetServiceId),
  ],
);

// 9. Incidents
export const incidents = pgTable(
  'incidents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentKey: text('incident_key').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    serviceId: uuid('service_id').references(() => services.id, { onDelete: 'set null' }),
    environment: text('environment').notNull().default('production'),
    severity: text('severity').notNull().default('SEV-2'),
    status: text('status').notNull().default('NEW'),
    category: text('category').notNull().default('API & Gateway'),
    source: text('source').notNull().default('Manual Report'),
    errorMessage: text('error_message').notNull().default(''),
    logs: text('logs').notNull().default(''),
    stackTrace: text('stack_trace').notNull().default(''),
    impactDescription: text('impact_description').notNull().default(''),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    assignedTeamId: uuid('assigned_team_id').references(() => teams.id, { onDelete: 'set null' }),
    duplicateOfId: uuid('duplicate_of_id'),
    relatedIncidentIds: jsonb('related_incident_ids').$type<string[]>().default([]).notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    detectedAt: timestamp('detected_at').defaultNow().notNull(),
    acknowledgedAt: timestamp('acknowledged_at'),
    mitigatedAt: timestamp('mitigated_at'),
    resolvedAt: timestamp('resolved_at'),
    closedAt: timestamp('closed_at'),
    closedApprovedById: uuid('closed_approved_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('incidents_org_idx').on(t.organizationId),
    index('incidents_status_idx').on(t.organizationId, t.status),
    index('incidents_severity_idx').on(t.organizationId, t.severity),
    index('incidents_service_idx').on(t.serviceId),
    uniqueIndex('incidents_org_key_idx').on(t.organizationId, t.incidentKey),
  ],
);

// 10. Incident Events (Timeline & Activity History)
export const incidentEvents = pgTable(
  'incident_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('inc_events_incident_idx').on(t.incidentId, t.createdAt)],
);

// 11. Incident Comments
export const incidentComments = pgTable(
  'incident_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    isInternal: boolean('is_internal').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('inc_comments_incident_idx').on(t.incidentId)],
);

// 12. Incident Attachments
export const incidentAttachments = pgTable(
  'incident_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    uploadedByUserId: uuid('uploaded_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull().default('text/plain'),
    sizeBytes: integer('size_bytes').notNull().default(0),
    contentText: text('content_text').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('inc_attachments_incident_idx').on(t.incidentId)],
);

// 13. AI Analysis Sessions (Orchestrator executions)
export const aiAnalysisSessions = pgTable(
  'ai_analysis_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    triggeredByUserId: uuid('triggered_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    model: text('model').notNull().default('openai/gpt-oss-120b'),
    memoryMode: text('memory_mode').notNull().default('WITH_MEMORY'), // WITH_MEMORY | WITHOUT_MEMORY
    status: text('status').notNull().default('RUNNING'), // RUNNING | COMPLETED | FAILED | CONFIGURATION_REQUIRED
    orchestratorStage: text('orchestrator_stage').notNull().default('TRIAGE'),
    agentOutputs: jsonb('agent_outputs').$type<Record<string, unknown>>().default({}).notNull(),
    tokenUsage: jsonb('token_usage')
      .$type<{ promptTokens: number; completionTokens: number; totalTokens: number }>()
      .default({ promptTokens: 0, completionTokens: 0, totalTokens: 0 })
      .notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (t) => [
    index('ai_sessions_org_idx').on(t.organizationId),
    index('ai_sessions_incident_idx').on(t.incidentId),
  ],
);

// 14. Root Cause Analyses
export const rootCauseAnalyses = pgTable(
  'root_cause_analyses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').references(() => aiAnalysisSessions.id, { onDelete: 'set null' }),
    hypothesisTitle: text('hypothesis_title').notNull(),
    description: text('description').notNull(),
    confidenceScore: real('confidence_score').notNull().default(0.5),
    rank: integer('rank').notNull().default(1),
    supportingEvidence: jsonb('supporting_evidence').$type<string[]>().default([]).notNull(),
    missingEvidence: jsonb('missing_evidence').$type<string[]>().default([]).notNull(),
    contributingFactors: jsonb('contributing_factors').$type<string[]>().default([]).notNull(),
    isVerified: boolean('is_verified').notNull().default(false),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('rca_incident_idx').on(t.incidentId)],
);

// 15. Recommendations (Require Human Approval)
export const recommendations = pgTable(
  'recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').references(() => aiAnalysisSessions.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    rationale: text('rationale').notNull().default(''),
    priority: text('priority').notNull().default('P1'),
    riskLevel: text('risk_level').notNull().default('MEDIUM'),
    dependencies: jsonb('dependencies').$type<string[]>().default([]).notNull(),
    rollbackPlan: text('rollback_plan').notNull().default(''),
    estimatedImpact: text('estimated_impact').notNull().default(''),
    sourceMemoryIds: jsonb('source_memory_ids').$type<string[]>().default([]).notNull(),
    approvalStatus: text('approval_status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED | COMPLETED
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    rejectionReason: text('rejection_reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('rec_incident_idx').on(t.incidentId)],
);

// 16. Resolutions
export const resolutions = pgTable(
  'resolutions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    recommendationId: uuid('recommendation_id').references(() => recommendations.id, { onDelete: 'set null' }),
    resolvedByUserId: uuid('resolved_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    summary: text('summary').notNull(),
    stepsExecuted: jsonb('steps_executed').$type<string[]>().default([]).notNull(),
    outcome: text('outcome').notNull().default('SUCCESSFUL'), // SUCCESSFUL | PARTIAL | FAILED
    failedApproaches: jsonb('failed_approaches').$type<string[]>().default([]).notNull(),
    verificationNotes: text('verification_notes').notNull().default(''),
    retainedToMemory: boolean('retained_to_memory').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('resolutions_incident_idx').on(t.incidentId)],
);

// 17. Runbooks
export const runbooks = pgTable(
  'runbooks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id').references(() => services.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    category: text('category').notNull(),
    contentMarkdown: text('content_markdown').notNull(),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    version: integer('version').notNull().default(1),
    executionCount: integer('execution_count').notNull().default(0),
    successCount: integer('success_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('runbooks_org_idx').on(t.organizationId)],
);

// 18. Runbook Executions
export const runbookExecutions = pgTable(
  'runbook_executions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    runbookId: uuid('runbook_id')
      .notNull()
      .references(() => runbooks.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id').references(() => incidents.id, { onDelete: 'set null' }),
    executedByUserId: uuid('executed_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    outcome: text('outcome').notNull().default('SUCCESSFUL'),
    notes: text('notes').notNull().default(''),
    durationMinutes: integer('duration_minutes').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('rb_exec_runbook_idx').on(t.runbookId)],
);

// 19. Postmortems
export const postmortems = pgTable(
  'postmortems',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .unique()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    reviewerUserId: uuid('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('DRAFT'), // DRAFT | IN_REVIEW | APPROVED
    executiveSummary: text('executive_summary').notNull().default(''),
    incidentDescription: text('incident_description').notNull().default(''),
    impactAssessment: text('impact_assessment').notNull().default(''),
    timeline: jsonb('timeline').$type<Array<{ time: string; event: string }>>().default([]).notNull(),
    detectionDetails: text('detection_details').notNull().default(''),
    rootCause: text('root_cause').notNull().default(''),
    contributingFactors: jsonb('contributing_factors').$type<string[]>().default([]).notNull(),
    resolutionProcess: text('resolution_process').notNull().default(''),
    recoveryInformation: text('recovery_information').notNull().default(''),
    whatWentWell: jsonb('what_went_well').$type<string[]>().default([]).notNull(),
    whatWentWrong: jsonb('what_went_wrong').$type<string[]>().default([]).notNull(),
    lessonsLearned: jsonb('lessons_learned').$type<string[]>().default([]).notNull(),
    preventiveActions: jsonb('preventive_actions').$type<string[]>().default([]).notNull(),
    followUpTasks: jsonb('follow_up_tasks')
      .$type<Array<{ title: string; owner?: string; status?: string }>>()
      .default([])
      .notNull(),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('postmortems_org_idx').on(t.organizationId)],
);

// 20. Hindsight Memory Operations Audit
export const memoryOperations = pgTable(
  'memory_operations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id').references(() => incidents.id, { onDelete: 'set null' }),
    operationType: text('operation_type').notNull(), // RETAIN | RECALL | REFLECT
    bankId: text('bank_id').notNull(),
    queryOrDocumentId: text('query_or_document_id').notNull(),
    status: text('status').notNull(), // SUCCESS | FAILED | CONFIGURATION_REQUIRED | PENDING
    requestPayload: jsonb('request_payload').$type<Record<string, unknown>>().default({}).notNull(),
    responsePayload: jsonb('response_payload').$type<Record<string, unknown>>().default({}).notNull(),
    externalOperationId: text('external_operation_id').notNull().default(''),
    resultsCount: integer('results_count').notNull().default(0),
    errorMessage: text('error_message').notNull().default(''),
    latencyMs: integer('latency_ms').notNull().default(0),
    triggeredByUserId: uuid('triggered_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('mem_ops_org_idx').on(t.organizationId, t.createdAt),
    index('mem_ops_incident_idx').on(t.incidentId),
  ],
);

// 21. Evaluation Runs (Mode A without memory vs Mode B with Hindsight memory)
export const evaluationRuns = pgTable(
  'evaluation_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    triggeredByUserId: uuid('triggered_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    modeASessionId: uuid('mode_a_session_id').references(() => aiAnalysisSessions.id, { onDelete: 'set null' }),
    modeBSessionId: uuid('mode_b_session_id').references(() => aiAnalysisSessions.id, { onDelete: 'set null' }),
    historicalMemoriesRetrieved: integer('historical_memories_retrieved').notNull().default(0),
    relevantContextCount: integer('relevant_context_count').notNull().default(0),
    reusedFixCount: integer('reused_fix_count').notNull().default(0),
    avoidedRepeatedTroubleshooting: boolean('avoided_repeated_troubleshooting').notNull().default(false),
    modeADurationMs: integer('mode_a_duration_ms').notNull().default(0),
    modeBDurationMs: integer('mode_b_duration_ms').notNull().default(0),
    actualResolutionMinutes: integer('actual_resolution_minutes'),
    qualitativeComparison: jsonb('qualitative_comparison').$type<Record<string, unknown>>().default({}).notNull(),
    status: text('status').notNull().default('COMPLETED'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('eval_runs_org_idx').on(t.organizationId, t.createdAt)],
);

// 22. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    recipientUserId: uuid('recipient_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id').references(() => incidents.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.recipientUserId, t.isRead)],
);

// 23. Integrations
export const integrations = pgTable(
  'integrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // GITHUB | SLACK | JIRA | WEBHOOK | MONITORING
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('CONFIGURATION_REQUIRED'), // CONFIGURATION_REQUIRED | CONNECTED | ERROR | DISABLED
    config: jsonb('config').$type<Record<string, unknown>>().default({}).notNull(),
    lastVerifiedAt: timestamp('last_verified_at'),
    lastError: text('last_error').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('integrations_org_idx').on(t.organizationId),
    uniqueIndex('integrations_org_provider_idx').on(t.organizationId, t.provider),
  ],
);

// 24. Webhook Events
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    integrationId: uuid('integration_id').references(() => integrations.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().default({}).notNull(),
    signatureValid: boolean('signature_valid').notNull().default(false),
    processingStatus: text('processing_status').notNull().default('RECEIVED'),
    createdIncidentId: uuid('created_incident_id').references(() => incidents.id, { onDelete: 'set null' }),
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('webhook_events_org_idx').on(t.organizationId, t.createdAt)],
);

// 25. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    details: jsonb('details').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_logs_org_idx').on(t.organizationId, t.createdAt)],
);

// Relations
export const organizationsRelations = relations(organizations, ({ many }) => ({
  memberships: many(memberships),
  teams: many(teams),
  services: many(services),
  incidents: many(incidents),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(memberships),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  organization: one(organizations, {
    fields: [memberships.organizationId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [memberships.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [memberships.roleId],
    references: [roles.id],
  }),
  team: one(teams, {
    fields: [memberships.teamId],
    references: [teams.id],
  }),
}));

export const incidentsRelations = relations(incidents, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [incidents.organizationId],
    references: [organizations.id],
  }),
  service: one(services, {
    fields: [incidents.serviceId],
    references: [services.id],
  }),
  events: many(incidentEvents),
  comments: many(incidentComments),
  rootCauseAnalyses: many(rootCauseAnalyses),
  recommendations: many(recommendations),
  resolutions: many(resolutions),
}));
