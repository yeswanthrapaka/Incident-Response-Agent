import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { triageOutputSchema } from '../../src/server/agents/triageAgent.ts';
import { rcaOutputSchema } from '../../src/server/agents/rootCauseAgent.ts';
import { resolutionAgentOutputSchema } from '../../src/server/agents/resolutionAgent.ts';
import { postmortemOutputSchema } from '../../src/server/agents/postmortemAgent.ts';
import { deriveOrganizationBankId } from '../../src/server/hindsight/hindsightService.ts';
import { getIntegrationHealthReport } from '../../src/server/config/env.ts';

describe('Groq Multi-Agent Structured Output Schemas', () => {
  it('validates strict Triage Agent output', () => {
    const result = triageOutputSchema.safeParse({
      incidentSummary: 'Checkout API experiencing connection pool saturation',
      technicalSymptoms: ['SQLSTATE 53300', 'p99 latency 4800ms'],
      classification: 'Database Connection Exhaustion',
      suggestedSeverity: 'SEV-1',
      affectedServices: ['checkout-api', 'postgres-primary'],
      verifiedFacts: ['Error logs confirm remaining connection slots reserved'],
      investigationContext: 'Investigate recent pool config deployment',
      hindsightSearchQuery: 'postgres connection slots exhausted checkout-api',
    });
    assert.equal(result.success, true);
  });

  it('rejects out-of-bounds RCA hypothesis confidence scores', () => {
    const bad = rcaOutputSchema.safeParse({
      hypotheses: [
        {
          title: 'Overly confident claim',
          description: 'Invalid score > 1',
          confidence: 1.4,
          supportingEvidence: ['log line'],
          missingEvidence: [],
          contributingFactors: [],
        },
      ],
      recommendedInvestigationSteps: ['Check pool metrics'],
      recurringProblemAssessment: 'Possible recurrence',
    });
    assert.equal(bad.success, false);
  });

  it('validates Resolution Agent and Postmortem Agent strict schemas', () => {
    const res = resolutionAgentOutputSchema.safeParse({
      recommendations: [
        {
          title: 'Revert connection pool timeout PR',
          description: 'Restore idle_in_transaction_session_timeout to 10s',
          rationale: 'Prevents zombie worker sessions holding locks',
          priority: 'P0',
          riskLevel: 'LOW',
          dependencies: ['checkout-api'],
          rollbackPlan: 'Re-apply previous Helm values revision',
          estimatedImpact: 'Frees held DB connections within 60s',
          historicalReferenceIds: ['mem-123'],
        },
      ],
      operationalRisks: ['Brief cache cold-start'],
      rollbackConsiderations: ['Monitor active DB sessions for 15 minutes'],
    });
    assert.equal(res.success, true);

    const pm = postmortemOutputSchema.safeParse({
      executiveSummary: 'A 22-minute checkout outage caused by connection pool misconfiguration.',
      incidentDescription: 'Connection saturation occurred following v2.4.1 rollout.',
      impactAssessment: 'Confirmed 504 errors on checkout endpoint.',
      detectionDetails: 'Alert fired via error-rate monitor.',
      rootCause: 'Unbounded worker idle timeout.',
      contributingFactors: ['Missing staging soak test'],
      resolutionProcess: 'Rolled back config and terminated idle transactions.',
      recoveryInformation: 'Full recovery verified at 10:42 UTC.',
      whatWentWell: ['Fast Hindsight recall matched prior DB incident'],
      whatWentWrong: ['Deployment bypassed canary check'],
      lessonsLearned: ['Enforce connection pool bounds in CI'],
      preventiveActions: ['Add pgBouncer saturation alert'],
      followUpTasks: [{ title: 'Add CI check for pool config', owner: 'SRE Lead', status: 'OPEN' }],
    });
    assert.equal(pm.success, true);
  });
});

describe('Hindsight Bank Isolation & Honest Health Reporting', () => {
  it('derives strictly isolated bank IDs per organization ID', () => {
    const bankA = deriveOrganizationBankId('11111111-1111-1111-1111-111111111111');
    const bankB = deriveOrganizationBankId('22222222-2222-2222-2222-222222222222');
    assert.equal(bankA, 'mm-org-11111111-1111-1111-1111-111111111111');
    assert.notEqual(bankA, bankB);
  });

  it('reports honest CONFIGURATION_REQUIRED when optional API keys are unset', () => {
    const report = getIntegrationHealthReport({ dbHealthy: true, dbDetail: 'OK' });
    if (!process.env['GROQ_API_KEY']) {
      assert.equal(report.groqAi.status, 'CONFIGURATION_REQUIRED');
    }
    if (!process.env['HINDSIGHT_API_KEY']) {
      assert.equal(report.hindsightCloud.status, 'CONFIGURATION_REQUIRED');
    }
    if (!process.env['REDIS_URL']) {
      assert.equal(report.redis.status, 'CONFIGURATION_REQUIRED');
    }
  });
});
