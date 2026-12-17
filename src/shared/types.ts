export type IncidentSeverity = 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4';

export type IncidentStatus =
  | 'NEW'
  | 'TRIAGED'
  | 'INVESTIGATING'
  | 'MITIGATING'
  | 'MONITORING'
  | 'RESOLVED'
  | 'CLOSED';

export type EnvironmentType = 'production' | 'staging' | 'development' | 'sandbox';

export type RoleName =
  | 'ORGANIZATION_ADMIN'
  | 'SRE_LEAD'
  | 'INCIDENT_COMMANDER'
  | 'DEVOPS_ENGINEER'
  | 'DEVELOPER'
  | 'VIEWER';

export type PermissionKey =
  | 'org:manage'
  | 'team:manage'
  | 'member:invite'
  | 'service:write'
  | 'incident:create'
  | 'incident:edit'
  | 'incident:assign'
  | 'incident:close'
  | 'ai:investigate'
  | 'recommendation:approve'
  | 'resolution:record'
  | 'runbook:write'
  | 'postmortem:write'
  | 'postmortem:approve'
  | 'memory:retain'
  | 'memory:recall'
  | 'integration:manage'
  | 'audit:read';

export type IntegrationStatus =
  | 'CONFIGURATION_REQUIRED'
  | 'CONNECTED'
  | 'ERROR'
  | 'DISABLED';

export type MemoryOperationType = 'RETAIN' | 'RECALL' | 'REFLECT';
export type MemoryOperationStatus =
  | 'SUCCESS'
  | 'FAILED'
  | 'CONFIGURATION_REQUIRED'
  | 'PENDING';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED';

export type ResolutionOutcome = 'SUCCESSFUL' | 'PARTIAL' | 'FAILED';

export interface StructuredHypothesis {
  title: string;
  description: string;
  confidence: number;
  supportingEvidence: string[];
  missingEvidence: string[];
  contributingFactors: string[];
}

export interface StructuredRecommendation {
  title: string;
  description: string;
  rationale: string;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  dependencies: string[];
  rollbackPlan: string;
  estimatedImpact: string;
  requiresHumanApproval: boolean;
  historicalReferenceIds: string[];
}

export interface AIInvestigationResult {
  incidentSummary: string;
  classification: string;
  suggestedSeverity: IncidentSeverity;
  affectedServices: string[];
  verifiedFacts: string[];
  hypotheses: StructuredHypothesis[];
  historicalMemoryReferences: Array<{
    memoryId: string;
    summary: string;
    relevance: string;
    outcomeType: 'SUCCESSFUL_FIX' | 'FAILED_APPROACH' | 'ROOT_CAUSE' | 'RUNBOOK' | 'INCIDENT';
  }>;
  recommendedInvestigationSteps: string[];
  recommendations: StructuredRecommendation[];
  operationalRisks: string[];
  rollbackConsiderations: string[];
}

export interface IntegrationHealthReport {
  postgresql: { status: IntegrationStatus; detail: string };
  firebaseAuth: { status: IntegrationStatus; detail: string };
  groqAi: { status: IntegrationStatus; model: string; detail: string };
  hindsightCloud: { status: IntegrationStatus; baseUrl: string; detail: string };
  redis: { status: IntegrationStatus; detail: string };
}
