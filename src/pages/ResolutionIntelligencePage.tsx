import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  SelectField,
  StatusBadge,
  Textarea,
} from '../components/ui/Primitives.tsx';

export function ResolutionIntelligencePage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [incidentId, setIncidentId] = useState(searchParams.get('incidentId') || '');

  // Resolution recording form
  const [summary, setSummary] = useState('');
  const [outcome, setOutcome] = useState<'SUCCESSFUL' | 'PARTIAL' | 'FAILED'>('SUCCESSFUL');
  const [stepsText, setStepsText] = useState('');
  const [failedText, setFailedText] = useState('');
  const [retainToHindsight, setRetainToHindsight] = useState(true);
  const [submitting, setSubmitting] = useState(false);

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

  const { data: invData } = useQuery({
    queryKey: ['investigations', activeOrg?.organizationId, incidentId],
    queryFn: () =>
      apiJson<{
        recommendations: Array<{
          id: string;
          title: string;
          description: string;
          rationale: string;
          priority: string;
          riskLevel: string;
          dependencies: string[];
          rollbackPlan: string;
          estimatedImpact: string;
          approvalStatus: string;
        }>;
      }>(`/api/v1/investigations/incidents/${incidentId}`),
    enabled: Boolean(activeOrg && incidentId),
  });

  const handleDecision = async (recId: string, decision: 'APPROVED' | 'REJECTED' | 'COMPLETED') => {
    try {
      await apiJson(`/api/v1/recommendations/${recId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      toast({ title: `Recommendation marked ${decision}`, variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['investigations', activeOrg?.organizationId, incidentId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
    } catch (err) {
      toast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unable to update recommendation',
        variant: 'error',
      });
    }
  };

  const handleRecordResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentId || summary.trim().length < 10) return;
    setSubmitting(true);
    try {
      const res = await apiJson<{
        retainResult?: { retainOutcome?: { status: string; errorMessage?: string } };
      }>(`/api/v1/resolutions/incidents/${incidentId}`, {
        method: 'POST',
        body: JSON.stringify({
          summary: summary.trim(),
          outcome,
          stepsExecuted: stepsText.split('\n').map((s) => s.trim()).filter(Boolean),
          failedApproaches: failedText.split('\n').map((s) => s.trim()).filter(Boolean),
          retainToHindsight,
        }),
      });
      const memStatus = res.retainResult?.retainOutcome?.status;
      toast({
        title: 'Resolution recorded in PostgreSQL',
        description: memStatus
          ? `Hindsight Cloud Retain status: ${memStatus}`
          : 'Resolution saved.',
        variant: memStatus === 'FAILED' ? 'info' : 'success',
      });
      setSummary('');
      setStepsText('');
      setFailedText('');
      queryClient.invalidateQueries({ queryKey: ['incident-detail', activeOrg?.organizationId, incidentId] });
      queryClient.invalidateQueries({ queryKey: ['memory-operations'] });
    } catch (err) {
      toast({
        title: 'Failed to record resolution',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Resolution Intelligence Center</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Human-gated remediation approvals, rollback plans, and Hindsight knowledge retention
          </p>
        </div>
        <SelectField
          aria-label="Select incident"
          className="w-full sm:w-80"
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

      <div className="p-3.5 rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827] text-xs flex items-center gap-2.5 text-[#64748B]">
        <ShieldAlert className="w-4 h-4 text-[#2563EB] shrink-0" />
        <span>
          Human-in-the-loop safeguard: MEMORY MATTERS never executes production infrastructure changes
          automatically. All recommended actions require authorized engineer approval.
        </span>
      </div>

      {/* AI Recommendations */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold">Recommended Remediation Actions</h2>
        {!invData?.recommendations.length ? (
          <EmptyState
            title="No AI recommendations generated yet"
            description="Run an AI Investigation on this incident to receive prioritized fixes with rollback plans."
          />
        ) : (
          invData.recommendations.map((rec) => (
            <Card key={rec.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xs text-[#2563EB]">{rec.priority}</span>
                  <CardTitle>{rec.title}</CardTitle>
                  <span className="text-xs text-[#64748B]">· Risk: {rec.riskLevel}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={rec.approvalStatus} />
                  {hasPermission('recommendation:approve') && rec.approvalStatus === 'PENDING' && (
                    <>
                      <Button size="sm" onClick={() => handleDecision(rec.id, 'APPROVED')}>
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDecision(rec.id, 'REJECTED')}>
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </Button>
                    </>
                  )}
                  {hasPermission('recommendation:approve') && rec.approvalStatus === 'APPROVED' && (
                    <Button size="sm" variant="teal" onClick={() => handleDecision(rec.id, 'COMPLETED')}>
                      Mark Completed
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-sm">{rec.description}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div>
                    <p className="font-semibold mb-1">Rationale & Impact</p>
                    <p className="text-[#64748B]">{rec.rationale}</p>
                    {rec.estimatedImpact && (
                      <p className="text-[#64748B] mt-1">Impact: {rec.estimatedImpact}</p>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Rollback Plan</p>
                    <p className="text-[#64748B]">{rec.rollbackPlan}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Record Actual Outcome & Retain to Hindsight */}
      {incidentId && hasPermission('resolution:record') && (
        <Card>
          <CardHeader>
            <CardTitle>Record Actual Resolution & Retain to Hindsight Cloud</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRecordResolution} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="res-outcome" className="block text-xs font-medium mb-1">
                    Outcome
                  </label>
                  <SelectField
                    id="res-outcome"
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                  >
                    <option value="SUCCESSFUL">SUCCESSFUL</option>
                    <option value="PARTIAL">PARTIAL</option>
                    <option value="FAILED">FAILED</option>
                  </SelectField>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={retainToHindsight}
                      onChange={(e) => setRetainToHindsight(e.target.checked)}
                    />
                    <span>Invoke Memory Learning Agent to retain validated knowledge in Hindsight Cloud</span>
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="res-summary" className="block text-xs font-medium mb-1">
                  Resolution Summary
                </label>
                <Textarea
                  id="res-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Describe what fixed the incident and how recovery was verified..."
                  required
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="res-steps" className="block text-xs font-medium mb-1">
                    Executed Steps (one per line)
                  </label>
                  <Textarea
                    id="res-steps"
                    rows={3}
                    value={stepsText}
                    onChange={(e) => setStepsText(e.target.value)}
                    placeholder="Increased PgBouncer max_client_conn&#10;Rolled back commit 9a4f2c"
                  />
                </div>
                <div>
                  <label htmlFor="res-failed" className="block text-xs font-medium mb-1">
                    Failed Troubleshooting Approaches (one per line, so Hindsight warns future responders)
                  </label>
                  <Textarea
                    id="res-failed"
                    rows={3}
                    value={failedText}
                    onChange={(e) => setFailedText(e.target.value)}
                    placeholder="Restarting stateless pods did not relieve connection saturation"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving & Retaining...' : 'Record Resolution'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
