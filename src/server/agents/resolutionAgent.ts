import { z } from 'zod';
import { runStructuredGroqCompletion } from '../groq/groqClient.ts';
import type { TriageAgentOutput } from './triageAgent.ts';
import type { RootCauseAgentOutput } from './rootCauseAgent.ts';
import type { HindsightMemoryAgentOutput } from './hindsightMemoryAgent.ts';

export const resolutionAgentOutputSchema = z.object({
  recommendations: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      rationale: z.string(),
      priority: z.enum(['P0', 'P1', 'P2', 'P3']),
      riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
      dependencies: z.array(z.string()),
      rollbackPlan: z.string(),
      estimatedImpact: z.string(),
      historicalReferenceIds: z.array(z.string()),
    }),
  ),
  operationalRisks: z.array(z.string()),
  rollbackConsiderations: z.array(z.string()),
});

export type ResolutionAgentOutput = z.infer<typeof resolutionAgentOutputSchema>;

const RESOLUTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          rationale: { type: 'string' },
          priority: { type: 'string', enum: ['P0', 'P1', 'P2', 'P3'] },
          riskLevel: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
          dependencies: { type: 'array', items: { type: 'string' } },
          rollbackPlan: { type: 'string' },
          estimatedImpact: { type: 'string' },
          historicalReferenceIds: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'title',
          'description',
          'rationale',
          'priority',
          'riskLevel',
          'dependencies',
          'rollbackPlan',
          'estimatedImpact',
          'historicalReferenceIds',
        ],
        additionalProperties: false,
      },
    },
    operationalRisks: { type: 'array', items: { type: 'string' } },
    rollbackConsiderations: { type: 'array', items: { type: 'string' } },
  },
  required: ['recommendations', 'operationalRisks', 'rollbackConsiderations'],
  additionalProperties: false,
} as const;

export async function runResolutionAgent(params: {
  model: string;
  triage: TriageAgentOutput;
  rca: RootCauseAgentOutput;
  memoryContext: HindsightMemoryAgentOutput | null;
}) {
  const systemPrompt = `You are the Resolution Agent inside MEMORY MATTERS.
Generate prioritized, human-approvable remediation recommendations with explicit rollback plans and operational risks.
Compare against historical fixes and avoid any previously failed troubleshooting approaches from Hindsight memory.
Never assume automated execution; every action requires human engineer approval. Only state estimatedImpact when supported by evidence.`;

  const userPrompt = JSON.stringify({
    triage: params.triage,
    rootCauseAnalysis: params.rca,
    historicalMemories: params.memoryContext ? params.memoryContext.recallOutcome.results : [],
    matchedRunbooks: params.memoryContext ? params.memoryContext.matchedRunbooks : [],
  });

  return runStructuredGroqCompletion({
    model: params.model,
    systemPrompt,
    userPrompt,
    schemaName: 'resolution_agent_output',
    jsonSchema: RESOLUTION_JSON_SCHEMA,
    zodValidator: resolutionAgentOutputSchema,
  });
}
