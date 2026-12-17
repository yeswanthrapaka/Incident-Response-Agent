import { z } from 'zod';
import { runStructuredGroqCompletion } from '../groq/groqClient.ts';

export const postmortemOutputSchema = z.object({
  executiveSummary: z.string(),
  incidentDescription: z.string(),
  impactAssessment: z.string(),
  detectionDetails: z.string(),
  rootCause: z.string(),
  contributingFactors: z.array(z.string()),
  resolutionProcess: z.string(),
  recoveryInformation: z.string(),
  whatWentWell: z.array(z.string()),
  whatWentWrong: z.array(z.string()),
  lessonsLearned: z.array(z.string()),
  preventiveActions: z.array(z.string()),
  followUpTasks: z.array(
    z.object({
      title: z.string(),
      owner: z.string(),
      status: z.string(),
    }),
  ),
});

export type PostmortemAgentOutput = z.infer<typeof postmortemOutputSchema>;

const POSTMORTEM_JSON_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    incidentDescription: { type: 'string' },
    impactAssessment: { type: 'string' },
    detectionDetails: { type: 'string' },
    rootCause: { type: 'string' },
    contributingFactors: { type: 'array', items: { type: 'string' } },
    resolutionProcess: { type: 'string' },
    recoveryInformation: { type: 'string' },
    whatWentWell: { type: 'array', items: { type: 'string' } },
    whatWentWrong: { type: 'array', items: { type: 'string' } },
    lessonsLearned: { type: 'array', items: { type: 'string' } },
    preventiveActions: { type: 'array', items: { type: 'string' } },
    followUpTasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          owner: { type: 'string' },
          status: { type: 'string' },
        },
        required: ['title', 'owner', 'status'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'executiveSummary',
    'incidentDescription',
    'impactAssessment',
    'detectionDetails',
    'rootCause',
    'contributingFactors',
    'resolutionProcess',
    'recoveryInformation',
    'whatWentWell',
    'whatWentWrong',
    'lessonsLearned',
    'preventiveActions',
    'followUpTasks',
  ],
  additionalProperties: false,
} as const;

export async function runPostmortemAgent(params: {
  model: string;
  incidentData: Record<string, unknown>;
  timeline: Array<{ time: string; event: string }>;
  rootCauses: unknown[];
  resolutions: unknown[];
}) {
  const systemPrompt = `You are the Postmortem Agent inside MEMORY MATTERS.
Synthesize an engineering-grade blameless postmortem report strictly from verified incident records, timeline events, root cause analyses, and resolution outcomes.
Never invent metrics, customer counts, or timestamps not present in the source records.`;

  const userPrompt = JSON.stringify({
    incident: params.incidentData,
    timeline: params.timeline,
    rootCauses: params.rootCauses,
    resolutions: params.resolutions,
  });

  return runStructuredGroqCompletion({
    model: params.model,
    systemPrompt,
    userPrompt,
    schemaName: 'postmortem_agent_output',
    jsonSchema: POSTMORTEM_JSON_SCHEMA,
    zodValidator: postmortemOutputSchema,
  });
}
