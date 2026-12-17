import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FlaskConical, Play } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  SelectField,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

interface EvalSession {
  id: string;
  status: string;
  durationMs: number;
  errorMessage: string;
  tokenUsage: { totalTokens: number };
  agentOutputs: {
    rootCauseAnalysis?: { hypotheses: Array<{ title: string; confidence: number }> };
    resolution?: { recommendations: Array<{ title: string; priority: string; historicalReferenceIds: string[] }> };
    hindsightMemory?: { resultsCount: number; status: string } | null;
  };
}

interface EvaluationItem {
  id: string;
  incidentId: string;
  incidentKey: string;
  incidentTitle: string;
  historicalMemoriesRetrieved: number;
  relevantContextCount: number;
  reusedFixCount: number;
  avoidedRepeatedTroubleshooting: boolean;
  modeADurationMs: number;
  modeBDurationMs: number;
  actualResolutionMinutes: number | null;
  status: string;
  createdAt: string;
  modeASession: EvalSession | null;
  modeBSession: EvalSession | null;
}

export function MemoryEvaluationLabPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [incidentId, setIncidentId] = useState(searchParams.get('incidentId') || '');
  const [running, setRunning] = useState(false);

  const { data: incidentsData } = useQuery({
    queryKey: ['incidents-picker', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ incidents: Array<{ id: string; incidentKey: string; title: string }> }>(
        '/api/v1/incidents?limit=50',
      ),
    enabled: Boolean(activeOrg),
  });

  useEffect(() => {
    if (!incidentId && incidentsData?.incidents.length) {
      setIncidentId(incidentsData.incidents[0].id);
    }
  }, [incidentsData, incidentId]);

  const { data: evalsData } = useQuery({
    queryKey: ['evaluations', activeOrg?.organizationId],
    queryFn: () => apiJson<{ evaluations: EvaluationItem[] }>('/api/v1/evaluations'),
    enabled: Boolean(activeOrg),
  });

  const handleRunEvaluation = async () => {
    if (!incidentId) return;
    setRunning(true);
    try {
      await apiJson(`/api/v1/evaluations/incidents/${incidentId}/run`, { method: 'POST' });
      toast({
        title: 'Mode A vs Mode B evaluation completed',
        description: 'Measured outcomes and side-by-side analysis saved.',
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['evaluations'] });
    } catch (err) {
      toast({
        title: 'Evaluation failed',
        description: err instanceof Error ? err.message : 'Unable to run evaluation',
        variant: 'error',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleExportReport = (ev: EvaluationItem) => {
    const blob = new Blob([JSON.stringify(ev, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `memory-eval-${ev.incidentKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latestEval = evalsData?.evaluations[0];

  const chartData = (evalsData?.evaluations || []).slice(0, 8).map((ev) => ({
    name: ev.incidentKey,
    memoriesRetrieved: ev.historicalMemoriesRetrieved,
    reusedFixes: ev.reusedFixCount,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Memory Impact Evaluation Lab</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Empirical comparison: Mode A (Current Evidence Only) vs Mode B (With Hindsight Cloud Memory)
        </p>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label htmlFor="eval-inc" className="block text-xs font-medium mb-1">
              Incident Under Evaluation
            </label>
            <SelectField
              id="eval-inc"
              value={incidentId}
              onChange={(e) => setIncidentId(e.target.value)}
            >
              <option value="">Select incident...</option>
              {(incidentsData?.incidents || []).map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.incidentKey} · {inc.title}
                </option>
              ))}
            </SelectField>
          </div>
          <Button
            onClick={handleRunEvaluation}
            disabled={!incidentId || running || !hasPermission('ai:investigate')}
          >
            <Play className="w-4 h-4" />
            {running ? 'Running Mode A & Mode B...' : 'Run A/B Memory Evaluation'}
          </Button>
        </CardContent>
      </Card>

      {!latestEval ? (
        <EmptyState
          icon={FlaskConical}
          title="No evaluation runs recorded yet"
          description="Select an incident and run an A/B evaluation to compare baseline Groq reasoning against Hindsight-augmented investigation."
        />
      ) : (
        <>
          {/* Measured Quantitative Metrics + Export */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  Latest Run: {latestEval.incidentKey} · {latestEval.incidentTitle}
                </CardTitle>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Measured execution counts & timestamps · {formatDateTime(latestEval.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={latestEval.status} />
                <Button size="sm" variant="outline" onClick={() => handleExportReport(latestEval)}>
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div className="p-3 rounded border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-[#64748B]">Memories Retrieved</p>
                <p className="text-xl font-display font-bold mt-1 tabular-nums text-[#14B8A6]">
                  {latestEval.historicalMemoriesRetrieved}
                </p>
              </div>
              <div className="p-3 rounded border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-[#64748B]">Historical Fixes Reused</p>
                <p className="text-xl font-display font-bold mt-1 tabular-nums">
                  {latestEval.reusedFixCount}
                </p>
              </div>
              <div className="p-3 rounded border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-[#64748B]">Mode A / Mode B AI Runtime</p>
                <p className="text-sm font-mono font-bold mt-1.5 tabular-nums">
                  {latestEval.modeADurationMs}ms vs {latestEval.modeBDurationMs}ms
                </p>
              </div>
              <div className="p-3 rounded border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-[#64748B]">Recorded Resolution Duration</p>
                <p className="text-xl font-display font-bold mt-1 tabular-nums">
                  {latestEval.actualResolutionMinutes !== null
                    ? `${latestEval.actualResolutionMinutes}m`
                    : 'Pending'}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Side-by-side Mode A vs Mode B Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card>
              <CardHeader>
                <CardTitle>Mode A · Without Hindsight Memory (Baseline)</CardTitle>
                <StatusBadge status={latestEval.modeASession?.status || 'UNKNOWN'} />
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {latestEval.modeASession?.errorMessage && (
                  <p className="text-[#D97706]">{latestEval.modeASession.errorMessage}</p>
                )}
                <div>
                  <p className="font-semibold mb-1">Hypotheses</p>
                  {(latestEval.modeASession?.agentOutputs?.rootCauseAnalysis?.hypotheses || []).map(
                    (h, i) => (
                      <div key={i} className="py-1.5 border-b border-[#E2E8F0] dark:border-slate-800">
                        {h.title} ({Math.round(h.confidence * 100)}%)
                      </div>
                    ),
                  )}
                </div>
                <div>
                  <p className="font-semibold mb-1">Recommendations</p>
                  {(latestEval.modeASession?.agentOutputs?.resolution?.recommendations || []).map(
                    (r, i) => (
                      <div key={i} className="py-1">
                        {r.priority} · {r.title}
                      </div>
                    ),
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-[#14B8A6]">
                  Mode B · With Hindsight Cloud Memory
                </CardTitle>
                <StatusBadge status={latestEval.modeBSession?.status || 'UNKNOWN'} />
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {latestEval.modeBSession?.errorMessage && (
                  <p className="text-[#D97706]">{latestEval.modeBSession.errorMessage}</p>
                )}
                <div>
                  <p className="font-semibold mb-1">Hypotheses (Memory-Augmented)</p>
                  {(latestEval.modeBSession?.agentOutputs?.rootCauseAnalysis?.hypotheses || []).map(
                    (h, i) => (
                      <div key={i} className="py-1.5 border-b border-[#E2E8F0] dark:border-slate-800">
                        {h.title} ({Math.round(h.confidence * 100)}%)
                      </div>
                    ),
                  )}
                </div>
                <div>
                  <p className="font-semibold mb-1">Recommendations (With Historical References)</p>
                  {(latestEval.modeBSession?.agentOutputs?.resolution?.recommendations || []).map(
                    (r, i) => (
                      <div key={i} className="py-1">
                        {r.priority} · {r.title}{' '}
                        {r.historicalReferenceIds.length > 0 && (
                          <span className="text-[#14B8A6] font-mono">
                            [{r.historicalReferenceIds.length} memory ref]
                          </span>
                        )}
                      </div>
                    ),
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Chart across runs */}
          {chartData.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Historical Context & Reused Fixes Across Evaluation Runs</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="memoriesRetrieved" name="Memories Retrieved" fill="#14B8A6" />
                    <Bar dataKey="reusedFixes" name="Fixes Reused" fill="#2563EB" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
