import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDurationMinutes,
  calculateReliabilityMetrics,
  computeTextSimilarityScore,
  isValidStatusTransition,
} from '../../src/shared/analyticsMath.ts';

describe('Incident Lifecycle Transitions', () => {
  it('allows standard progression and reopening of resolved/closed incidents', () => {
    assert.equal(isValidStatusTransition('NEW', 'TRIAGED'), true);
    assert.equal(isValidStatusTransition('TRIAGED', 'INVESTIGATING'), true);
    assert.equal(isValidStatusTransition('INVESTIGATING', 'MITIGATING'), true);
    assert.equal(isValidStatusTransition('MITIGATING', 'MONITORING'), true);
    assert.equal(isValidStatusTransition('MONITORING', 'RESOLVED'), true);
    assert.equal(isValidStatusTransition('RESOLVED', 'CLOSED'), true);
    assert.equal(isValidStatusTransition('RESOLVED', 'INVESTIGATING'), true);
    assert.equal(isValidStatusTransition('CLOSED', 'INVESTIGATING'), true);
  });

  it('rejects invalid lifecycle shortcuts', () => {
    assert.equal(isValidStatusTransition('NEW', 'CLOSED'), false);
    assert.equal(isValidStatusTransition('CLOSED', 'RESOLVED'), false);
    assert.equal(isValidStatusTransition('TRIAGED', 'CLOSED'), false);
  });
});

describe('Duration and Reliability Metrics Calculations', () => {
  it('returns safe empty-state analytics when no incidents or resolutions exist', () => {
    const metrics = calculateReliabilityMetrics([], []);
    assert.equal(metrics.totalIncidents, 0);
    assert.equal(metrics.activeIncidents, 0);
    assert.equal(metrics.criticalIncidents, 0);
    assert.equal(metrics.resolvedIncidents, 0);
    assert.equal(metrics.avgMttaMinutes, null);
    assert.equal(metrics.avgMttrMinutes, null);
    assert.equal(metrics.recurrenceRatePct, 0);
    assert.equal(metrics.resolutionEffectivenessPct, null);
  });

  it('computes accurate MTTA, MTTR, recurrence rate, and resolution effectiveness', () => {
    const base = new Date('2026-06-01T10:00:00.000Z').getTime();
    const incidents = [
      {
        id: '1',
        severity: 'SEV-1',
        status: 'RESOLVED',
        category: 'Database & Storage',
        serviceId: 'svc-1',
        assignedTeamId: 'team-1',
        isRecurring: true,
        detectedAt: new Date(base),
        acknowledgedAt: new Date(base + 10 * 60_000), // 10 min
        resolvedAt: new Date(base + 50 * 60_000), // 50 min
      },
      {
        id: '2',
        severity: 'SEV-2',
        status: 'INVESTIGATING',
        category: 'API & Gateway',
        serviceId: 'svc-2',
        assignedTeamId: 'team-1',
        isRecurring: false,
        detectedAt: new Date(base),
        acknowledgedAt: new Date(base + 20 * 60_000), // 20 min
        resolvedAt: null,
      },
      {
        id: '3',
        severity: 'SEV-3',
        status: 'CLOSED',
        category: 'API & Gateway',
        serviceId: 'svc-2',
        assignedTeamId: null,
        isRecurring: false,
        detectedAt: new Date(base),
        acknowledgedAt: null,
        resolvedAt: new Date(base + 30 * 60_000), // 30 min
      },
    ];

    const resolutions = [
      { outcome: 'SUCCESSFUL' },
      { outcome: 'SUCCESSFUL' },
      { outcome: 'FAILED' },
      { outcome: 'PARTIAL' },
    ];

    const metrics = calculateReliabilityMetrics(incidents, resolutions);
    assert.equal(metrics.totalIncidents, 3);
    assert.equal(metrics.activeIncidents, 1);
    assert.equal(metrics.criticalIncidents, 1);
    assert.equal(metrics.resolvedIncidents, 2);
    assert.equal(metrics.avgMttaMinutes, 15);
    assert.equal(metrics.avgMttrMinutes, 40);
    assert.equal(metrics.recurrenceRatePct, 33.3);
    assert.equal(metrics.resolutionEffectivenessPct, 50);
  });

  it('guards against negative or invalid durations', () => {
    assert.equal(
      calculateDurationMinutes('2026-06-01T10:05:00Z', '2026-06-01T10:00:00Z'),
      null,
    );
    assert.equal(calculateDurationMinutes(null, '2026-06-01T10:00:00Z'), null);
    assert.equal(calculateDurationMinutes('invalid', '2026-06-01T10:00:00Z'), null);
  });
});

describe('Duplicate & Text Similarity Scoring', () => {
  it('scores identical symptom descriptions at 1.0 and disjoint texts at 0', () => {
    const scoreSame = computeTextSimilarityScore(
      'PostgreSQL connection pool exhausted on checkout service',
      'PostgreSQL connection pool exhausted on checkout service',
    );
    const scoreDisjoint = computeTextSimilarityScore(
      'PostgreSQL connection pool exhausted',
      'DNS certificate expiry on edge CDN',
    );
    assert.equal(scoreSame, 1);
    assert.equal(scoreDisjoint, 0);
  });
});
