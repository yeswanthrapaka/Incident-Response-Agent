import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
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
  SelectField,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

export function RootCauseAnalysisPage() {
  const { activeOrg } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [incidentId, setIncidentId] = useState('');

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

  const { data } = useQuery({
    queryKey: ['investigations', activeOrg?.organizationId, incidentId],
    queryFn: () =>
      apiJson<{
        rootCauseAnalyses: Array<{
          id: string;
          hypothesisTitle: string;
          description: string;
          confidenceScore: number;
          rank: number;
          supportingEvidence: string[];
          missingEvidence: string[];
          contributingFactors: string[];
          isVerified: boolean;
        }>;
      }>(`/api/v1/investigations/incidents/${incidentId}`),
    enabled: Boolean(activeOrg && incidentId),
  });

  const handleVerify = async (rcaId: string) => {
    try {
      await apiJson(`/api/v1/root-causes/${rcaId}/verify`, { method: 'POST' });
      toast({ title: 'Root cause hypothesis verified by engineer', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['investigations', activeOrg?.organizationId, incidentId] });
    } catch (err) {
      toast({
        title: 'Verification failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Root Cause Analysis</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Ranked causal hypotheses, supporting evidence, missing proof, and human verification
          </p>
        </div>
        <SelectField
          aria-label="Select incident for RCA"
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

      {!data?.rootCauseAnalyses.length ? (
        <EmptyState
          title="No root cause hypotheses recorded for this incident"
          description="Run an AI Investigation on the incident to generate ranked root cause hypotheses."
        />
      ) : (
        <div className="space-y-4">
          {data.rootCauseAnalyses.map((rca) => (
            <Card key={rca.id}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-[#2563EB]">Rank #{rca.rank}</span>
                  <CardTitle>{rca.hypothesisTitle}</CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-[#64748B]">
                    {Math.round(rca.confidenceScore * 100)}% confidence
                  </span>
                  <StatusBadge status={rca.isVerified ? 'APPROVED' : 'PENDING'} />
                  {!rca.isVerified && (
                    <Button size="sm" variant="outline" onClick={() => handleVerify(rca.id)}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Cause
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <p className="text-sm">{rca.description}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <p className="font-semibold mb-1">Supporting Evidence</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                      {rca.supportingEvidence.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Missing Evidence</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                      {rca.missingEvidence.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Contributing Factors</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                      {rca.contributingFactors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
