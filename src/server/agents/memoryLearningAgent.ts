import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { resolutions } from '../../db/schema.ts';
import { retainIncidentKnowledge, type HindsightRetainOutcome } from '../hindsight/hindsightService.ts';

export async function runMemoryLearningAgent(params: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incident: {
    id: string;
    incidentKey: string;
    title: string;
    description: string;
    severity: string;
    category: string;
    environment: string;
    serviceName?: string | null;
    errorMessage: string;
  };
  resolution: {
    id: string;
    summary: string;
    outcome: 'SUCCESSFUL' | 'PARTIAL' | 'FAILED';
    stepsExecuted: string[];
    failedApproaches: string[];
    verificationNotes: string;
    retainedToMemory: boolean;
  };
  rootCauseSummary?: string;
  lessonsLearned?: string[];
  triggeredByUserId: string;
}): Promise<{ skippedDuplicate: boolean; retainOutcome?: HindsightRetainOutcome }> {
  // Prevent duplicate retention for an already-retained resolution record
  if (params.resolution.retainedToMemory) {
    return { skippedDuplicate: true };
  }

  const documentId = `incident-${params.incident.incidentKey}-resolution-${params.resolution.id}`;

  const knowledgeBlocks = [
    `INCIDENT ${params.incident.incidentKey}: ${params.incident.title}`,
    `Severity: ${params.incident.severity} | Category: ${params.incident.category} | Environment: ${params.incident.environment}${params.incident.serviceName ? ` | Service: ${params.incident.serviceName}` : ''}`,
    `Symptoms & Description: ${params.incident.description}`,
    params.incident.errorMessage ? `Error Signature: ${params.incident.errorMessage}` : '',
    params.rootCauseSummary ? `Root Cause: ${params.rootCauseSummary}` : '',
    `Resolution Outcome: ${params.resolution.outcome}`,
    `Resolution Summary: ${params.resolution.summary}`,
    params.resolution.stepsExecuted.length > 0
      ? `Successful/Executed Steps:\n- ${params.resolution.stepsExecuted.join('\n- ')}`
      : '',
    params.resolution.failedApproaches.length > 0
      ? `Failed Troubleshooting Approaches (Avoid repeating):\n- ${params.resolution.failedApproaches.join('\n- ')}`
      : '',
    params.resolution.verificationNotes
      ? `Verification Notes: ${params.resolution.verificationNotes}`
      : '',
    params.lessonsLearned && params.lessonsLearned.length > 0
      ? `Lessons Learned:\n- ${params.lessonsLearned.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const tags = [
    params.incident.severity.toLowerCase(),
    params.incident.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    `outcome-${params.resolution.outcome.toLowerCase()}`,
    ...(params.incident.serviceName
      ? [params.incident.serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')]
      : []),
  ];

  const retainOutcome = await retainIncidentKnowledge({
    organizationId: params.organizationId,
    organizationName: params.organizationName,
    bankId: params.bankId,
    incidentId: params.incident.id,
    documentId,
    content: knowledgeBlocks,
    context: `Validated incident resolution outcome (${params.resolution.outcome}) for ${params.incident.incidentKey}`,
    tags,
    metadata: {
      incident_key: params.incident.incidentKey,
      severity: params.incident.severity,
      outcome: params.resolution.outcome,
    },
    triggeredByUserId: params.triggeredByUserId,
  });

  if (retainOutcome.status === 'SUCCESS') {
    await db
      .update(resolutions)
      .set({ retainedToMemory: true })
      .where(eq(resolutions.id, params.resolution.id));
  }

  return { skippedDuplicate: false, retainOutcome };
}
