import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bot, Database, Play } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import { GROQ_SUPPORTED_MODELS } from '../shared/constants.ts';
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

export function AIInvestigationPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [selectedIncidentId, setSelectedIncidentId] = useState(searchParams.get('incidentId') || '');
  const [memoryMode, setMemoryMode] = useState<'WITH_MEMORY' | 'WITHOUT_MEMORY'>('WITH_MEMORY');
  const [model, setModel] = useState(activeOrg?.groqModel || 'openai/gpt-oss-120b');
  const [running, setRunning] = useState(false);

  const { data: incidentsData } = useQuery({
    queryKey: ['incidents-picker', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ incidents: Array<{ id: string; incidentKey: string; title: string; severity: string }> }>(
        '/api/v1/incidents?limit=50',
      ),
    enabled: Boolean(activeOrg),
  });

  useEffect(() => {
    if (!selectedIncidentId && incidentsData?.incidents.length) {
      setSelectedIncidentId(incidentsData.incidents[0].id);
    }
  }, [incidentsData, selectedIncidentId]);

  const { data: invData, isLoading } = useQuery({
    queryKey: ['investigations', activeOrg?.organizationId, selectedIncidentId],
    queryFn: () =>
      apiJson<{
        sessions: Array<{
          id: string;
          model: string;
          memoryMode: string;
          status: string;
          orchestratorStage: string;
          durationMs: number;
          errorMessage: string;
          tokenUsage: { promptTokens: number; completionTokens: number; totalTokens: number };
          agentOutputs: {
            triage?: {
              incidentSummary: string;
              classification: string;
              suggestedSeverity: string;
              verifiedFacts: string[];
              technicalSymptoms: string[];
            };
            hindsightMemory?: {
              status: string;
              resultsCount: number;
              errorMessage?: string;
              results: Array<{ id: string; text: string; type: string }>;
            } | null;
            rootCauseAnalysis?: {
              hypotheses: Array<{
                title: string;
                description: string;
                confidence: number;
                supportingEvidence: string[];
                missingEvidence: string[];
              }>;
              recommendedInvestigationSteps: string[];
            };
            resolution?: {
              recommendations: Array<{
                title: string;
                priority: string;
                riskLevel: string;
                rollbackPlan: string;
              }>;
              operationalRisks: string[];
            };
          };
          createdAt: string;
        }>;
      }>(`/api/v1/investigations/incidents/${selectedIncidentId}`),
    enabled: Boolean(activeOrg && selectedIncidentId),
  });

  const handleRunOrchestrator = async () => {
    if (!selectedIncidentId) return;
    setRunning(true);
    try {
      const res = await apiJson<{ session: { status: string; errorMessage: string } }>(
        `/api/v1/investigations/incidents/${selectedIncidentId}/run`,
        {
          method: 'POST',
          body: JSON.stringify({ memoryMode, model }),
        },
      );
      if (res.session.status === 'COMPLETED') {
        toast({ title: 'Multi-agent investigation completed', variant: 'success' });
      } else {
        toast({
          title: `Investigation status: ${res.session.status}`,
          description: res.session.errorMessage || 'Check Groq / Hindsight configuration.',
          variant: 'error',
        });
      }
      queryClient.invalidateQueries({ queryKey: ['investigations', activeOrg?.organizationId, selectedIncidentId] });
    } catch (err) {
      toast({
        title: 'Investigation failed',
        description: err instanceof Error ? err.message : 'Orchestrator error',
        variant: 'error',
      });
    } finally {
      setRunning(false);
    }
  };

  const latestSession = invData?.sessions[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">AI Investigation Workspace</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Coordinated Triage, Hindsight Memory, Root Cause Analysis, and Resolution Agents via Groq
        </p>
      </div>

      {/* Control Bar */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="inv-inc" className="block text-xs font-medium mb-1">
              Target Incident
            </label>
            <SelectField
              id="inv-inc"
              value={selectedIncidentId}
              onChange={(e) => setSelectedIncidentId(e.target.value)}
            >
              <option value="">Select incident...</option>
              {(incidentsData?.incidents || []).map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.incidentKey} · {inc.title}
                </option>
              ))}
            </SelectField>
          </div>
          <div>
            <label htmlFor="inv-mode" className="block text-xs font-medium mb-1">
              Memory Mode
            </label>
            <SelectField
              id="inv-mode"
              value={memoryMode}
              onChange={(e) => setMemoryMode(e.target.value as typeof memoryMode)}
            >
              <option value="WITH_MEMORY">With Hindsight Memory</option>
              <option value="WITHOUT_MEMORY">Without Memory (Baseline)</option>
            </SelectField>
          </div>
          <div>
            <label htmlFor="inv-model" className="block text-xs font-medium mb-1">
              Groq Model
            </label>
            <SelectField id="inv-model" value={model} onChange={(e) => setModel(e.target.value)}>
              {GROQ_SUPPORTED_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </SelectField>
          </div>
          <Button
            onClick={handleRunOrchestrator}
            disabled={!selectedIncidentId || running || !hasPermission('ai:investigate')}
          >
            <Play className="w-4 h-4" />
            {running ? 'Running Agents...' : 'Run Multi-Agent Analysis'}
          </Button>
        </CardContent>
      </Card>

      {!selectedIncidentId ? (
        <EmptyState
          icon={Bot}
          title="No incident selected"
          description="Create or select an incident to trigger the coordinated multi-agent orchestrator."
        />
      ) : isLoading ? (
        <p className="text-xs text-[#64748B]">Loading investigation sessions...</p>
      ) : !latestSession ? (
        <EmptyState
          icon={Bot}
          title="No AI analysis sessions yet"
          description="Click Run Multi-Agent Analysis to execute Triage, Hindsight Recall, RCA, and Resolution planning."
        />
      ) : (
        <div className="space-y-5">
          {/* Session Status Banner */}
          <Card>
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={latestSession.status} />
                <span className="font-mono">{latestSession.model}</span>
                <span>·</span>
                <span>{latestSession.memoryMode}</span>
                <span>·</span>
                <span className="tabular-nums">{latestSession.durationMs}ms</span>
                <span>·</span>
                <span className="tabular-nums">{latestSession.tokenUsage.totalTokens} tokens</span>
              </div>
              <span className="text-[#64748B] tabular-nums">{formatDateTime(latestSession.createdAt)}</span>
            </CardContent>
          </Card>

          {latestSession.errorMessage && (
            <div className="p-4 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Configuration or Execution Notice</p>
                <p className="mt-0.5">{latestSession.errorMessage}</p>
              </div>
            </div>
          )}

          {latestSession.agentOutputs.triage && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card>
                <CardHeader>
                  <CardTitle>01. Triage Agent · Verified Facts</CardTitle>
                  <span className="text-xs text-[#64748B]">
                    {latestSession.agentOutputs.triage.classification}
                  </span>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <p className="leading-relaxed">{latestSession.agentOutputs.triage.incidentSummary}</p>
                  <div>
                    <p className="font-semibold text-[#22A06B] mb-1">Verified Facts (Observed)</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {latestSession.agentOutputs.triage.verifiedFacts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#14B8A6]" />
                    <span>02. Hindsight Memory Agent</span>
                  </CardTitle>
                  {latestSession.agentOutputs.hindsightMemory && (
                    <StatusBadge status={latestSession.agentOutputs.hindsightMemory.status} />
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {!latestSession.agentOutputs.hindsightMemory ? (
                    <p className="text-[#64748B]">Skipped (Baseline Mode: WITHOUT_MEMORY)</p>
                  ) : latestSession.agentOutputs.hindsightMemory.results.length === 0 ? (
                    <p className="text-[#64748B]">
                      {latestSession.agentOutputs.hindsightMemory.errorMessage ||
                        'No historical memories matched in this bank yet.'}
                    </p>
                  ) : (
                    latestSession.agentOutputs.hindsightMemory.results.map((m) => (
                      <div key={m.id} className="p-2.5 rounded border border-[#14B8A6]/30 bg-[#14B8A6]/5">
                        <p className="font-mono text-[11px] text-[#14B8A6] mb-1">{m.type} · {m.id}</p>
                        <p>{m.text}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {latestSession.agentOutputs.rootCauseAnalysis && (
            <Card>
              <CardHeader>
                <CardTitle>03. Root Cause Analysis Agent · AI Hypotheses (Requires Verification)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {latestSession.agentOutputs.rootCauseAnalysis.hypotheses.map((h, i) => (
                  <div key={i} className="p-4 rounded-md border border-[#E2E8F0] dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold">
                        #{i + 1} · {h.title}
                      </h4>
                      <span className="font-mono text-[#2563EB] tabular-nums">
                        {Math.round(h.confidence * 100)}% confidence
                      </span>
                    </div>
                    <p className="text-[#64748B] dark:text-slate-300">{h.description}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="font-medium mb-1">Supporting Evidence</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[#64748B]">
                          {h.supportingEvidence.map((e, j) => (
                            <li key={j}>{e}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-medium mb-1">Missing Evidence to Confirm</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[#64748B]">
                          {h.missingEvidence.map((e, j) => (
                            <li key={j}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
