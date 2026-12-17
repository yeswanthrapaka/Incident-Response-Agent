import { z } from 'zod';
import { runStructuredGroqCompletion } from '../groq/groqClient.ts';
import type { TriageAgentOutput } from './triageAgent.ts';
import type { HindsightMemoryAgentOutput } from './hindsightMemoryAgent.ts';

export const rcaOutputSchema = z.object({
  hypotheses: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      confidence: z.number().min(0).max(1),
      supportingEvidence: z.array(z.string()),
      missingEvidence: z.array(z.string()),
      contributingFactors: z.array(z.string()),
    }),
  ),
  recommendedInvestigationSteps: z.array(z.string()),
  recurringProblemAssessment: z.string(),
});

export type RootCauseAgentOutput = z.infer<typeof rcaOutputSchema>;

const RCA_JSON_SCHEMA = {
  type: 'object',
  properties: {
    hypotheses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          confidence: { type: 'number' },
          supportingEvidence: { type: 'array', items: { type: 'string' } },
          missingEvidence: { type: 'array', items: { type: 'string' } },
          contributingFactors: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'title',
          'description',
          'confidence',
          'supportingEvidence',
          'missingEvidence',
          'contributingFactors',
        ],
        additionalProperties: false,
      },
    },
    recommendedInvestigationSteps: { type: 'array', items: { type: 'string' } },
    recurringProblemAssessment: { type: 'string' },
  },
  required: ['hypotheses', 'recommendedInvestigationSteps', 'recurringProblemAssessment'],
  additionalProperties: false,
} as const;

export async function runRootCauseAgent(params: {
  model: string;
  triage: TriageAgentOutput;
  rawIncident: {
    title: string;
    description: string;
    errorMessage: string;
    logs: string;
    stackTrace: string;
    environment: string;
  };
  memoryContext: HindsightMemoryAgentOutput | null;
}) {
  const systemPrompt = `You are the Root Cause Analysis Agent inside MEMORY MATTERS.
Analyze verified symptoms, logs, and stack traces.
Rank root cause hypotheses from most likely to least likely with calibrated confidence (0.0 to 1.0).
Explicitly list supportingEvidence (grounded in provided data/memory) and missingEvidence (what engineers must still verify).
Never fabricate evidence or claim certainty without proof.`;

  const userPrompt = JSON.stringify({
    triage: params.triage,
    incidentEvidence: params.rawIncident,
    historicalMemoryMode: params.memoryContext ? 'WITH_HINDSIGHT_MEMORY' : 'WITHOUT_MEMORY',
    hindsightMemories: params.memoryContext
      ? params.memoryContext.recallOutcome.results
      : [],
    matchedRunbooks: params.memoryContext ? params.memoryContext.matchedRunbooks : [],
  });

  return runStructuredGroqCompletion({
    model: params.model,
    systemPrompt,
    userPrompt,
    schemaName: 'root_cause_agent_output',
    jsonSchema: RCA_JSON_SCHEMA,
    zodValidator: rcaOutputSchema,
  });
}
