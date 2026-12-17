import { ALLOWED_STATUS_TRANSITIONS } from './constants.ts';
import type { IncidentSeverity, IncidentStatus, ResolutionOutcome } from './types.ts';

export interface IncidentMetricRow {
  id: string;
  severity: IncidentSeverity | string;
  status: IncidentStatus | string;
  category: string;
  serviceId: string | null;
  assignedTeamId: string | null;
  isRecurring: boolean;
  detectedAt: Date | string;
  acknowledgedAt: Date | string | null;
  resolvedAt: Date | string | null;
}

export interface ResolutionMetricRow {
  outcome: ResolutionOutcome | string;
}

export function isValidStatusTransition(from: IncidentStatus, to: IncidentStatus): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_STATUS_TRANSITIONS[from] ?? [];
  return allowed.includes(to);
}

export function calculateDurationMinutes(start: Date | string | null, end: Date | string | null): number | null {
  if (!start || !end) return null;
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  return Math.round(((endMs - startMs) / 60000) * 10) / 10;
}

export function calculateReliabilityMetrics(
  incidentRows: IncidentMetricRow[],
  resolutionRows: ResolutionMetricRow[],
) {
  const totalIncidents = incidentRows.length;
  const activeIncidents = incidentRows.filter(
    (i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED',
  ).length;
  const criticalIncidents = incidentRows.filter(
    (i) => i.severity === 'SEV-1' && i.status !== 'CLOSED',
  ).length;
  const resolvedIncidents = incidentRows.filter(
    (i) => i.status === 'RESOLVED' || i.status === 'CLOSED',
  ).length;
  const recurringIncidents = incidentRows.filter((i) => i.isRecurring).length;

  const mttaSamples = incidentRows
    .map((i) => calculateDurationMinutes(i.detectedAt, i.acknowledgedAt))
    .filter((v): v is number => v !== null);

  const mttrSamples = incidentRows
    .map((i) => calculateDurationMinutes(i.detectedAt, i.resolvedAt))
    .filter((v): v is number => v !== null);

  const avgMttaMinutes =
    mttaSamples.length > 0
      ? Math.round((mttaSamples.reduce((a, b) => a + b, 0) / mttaSamples.length) * 10) / 10
      : null;

  const avgMttrMinutes =
    mttrSamples.length > 0
      ? Math.round((mttrSamples.reduce((a, b) => a + b, 0) / mttrSamples.length) * 10) / 10
      : null;

  const recurrenceRatePct =
    totalIncidents > 0
      ? Math.round((recurringIncidents / totalIncidents) * 1000) / 10
      : 0;

  const successfulResolutions = resolutionRows.filter((r) => r.outcome === 'SUCCESSFUL').length;
  const resolutionEffectivenessPct =
    resolutionRows.length > 0
      ? Math.round((successfulResolutions / resolutionRows.length) * 1000) / 10
      : null;

  const severityCounts: Record<string, number> = {
    'SEV-1': 0,
    'SEV-2': 0,
    'SEV-3': 0,
    'SEV-4': 0,
  };
  const categoryCounts: Record<string, number> = {};

  for (const row of incidentRows) {
    severityCounts[row.severity] = (severityCounts[row.severity] || 0) + 1;
    categoryCounts[row.category] = (categoryCounts[row.category] || 0) + 1;
  }

  return {
    totalIncidents,
    activeIncidents,
    criticalIncidents,
    resolvedIncidents,
    recurringIncidents,
    avgMttaMinutes,
    avgMttrMinutes,
    recurrenceRatePct,
    resolutionEffectivenessPct,
    severityDistribution: Object.entries(severityCounts).map(([severity, count]) => ({
      severity,
      count,
    })),
    categoryDistribution: Object.entries(categoryCounts).map(([category, count]) => ({
      category,
      count,
    })),
  };
}

export function computeTextSimilarityScore(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100) / 100;
}
