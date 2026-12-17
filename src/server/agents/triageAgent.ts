import { z } from 'zod';
import { runStructuredGroqCompletion } from '../groq/groqClient.ts';

export const triageOutputSchema = z.object({
  incidentSummary: z.string(),
  technicalSymptoms: z.array(z.string()),
  classification: z.string(),
  suggestedSeverity: z.enum(['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4']),
  affectedServices: z.array(z.string()),
  verifiedFacts: z.array(z.string()),
  investigationContext: z.string(),
  hindsightSearchQuery: z.string(),
});

export type TriageAgentOutput = z.infer<typeof triageOutputSchema>;

const TRIAGE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    incidentSummary: { type: 'string' },
    technicalSymptoms: { type: 'array', items: { type: 'string' } },
    classification: { type: 'string' },
    suggestedSeverity: { type: 'string', enum: ['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'] },
    affectedServices: { type: 'array', items: { type: 'string' } },
    verifiedFacts: { type: 'array', items: { type: 'string' } },
    investigationContext: { type: 'string' },
    hindsightSearchQuery: { type: 'string' },
  },
  required: [
    'incidentSummary',
    'technicalSymptoms',
    'classification',
    'suggestedSeverity',
    'affectedServices',
    'verifiedFacts',
    'investigationContext',
    'hindsightSearchQuery',
  ],
  additionalProperties: false,
} as const;

export async function runTriageAgent(params: {
  model: string;
  incident: {
    incidentKey: string;
    title: string;
    description: string;
    severity: string;
    category: string;
    environment: string;
    errorMessage: string;
    logs: string;
    stackTrace: string;
    impactDescription: string;
    serviceName?: string | null;
  };
  candidateDuplicates: Array<{ incidentKey: string; title: string; similarity: number }>;
}) {
  const systemPrompt = `You are the Triage Agent inside MEMORY MATTERS, an enterprise incident intelligence platform.
Extract only verified technical facts present in the incident payload. Do not invent metrics or unobserved causes.
Produce a concise hindsightSearchQuery optimized to retrieve similar historical incidents, root causes, and fixes.`;

  const userPrompt = JSON.stringify({
    incident: params.incident,
    candidateDuplicates: params.candidateDuplicates,
  });

  return runStructuredGroqCompletion({
    model: params.model,
    systemPrompt,
    userPrompt,
    schemaName: 'triage_agent_output',
    jsonSchema: TRIAGE_JSON_SCHEMA,
    zodValidator: triageOutputSchema,
  });
}
