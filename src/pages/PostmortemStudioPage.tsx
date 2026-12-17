import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { jsPDF } from 'jspdf';
import { CheckCircle2, Download, FileText, Sparkles } from 'lucide-react';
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
  Textarea,
} from '../components/ui/Primitives.tsx';

interface PostmortemItem {
  id: string;
  incidentId: string;
  incidentKey: string;
  incidentTitle: string;
  status: string;
  executiveSummary: string;
  incidentDescription: string;
  impactAssessment: string;
  detectionDetails: string;
  rootCause: string;
  contributingFactors: string[];
  resolutionProcess: string;
  recoveryInformation: string;
  whatWentWell: string[];
  whatWentWrong: string[];
  lessonsLearned: string[];
  preventiveActions: string[];
  timeline: Array<{ time: string; event: string }>;
}

export function PostmortemStudioPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [selectedIncidentId, setSelectedIncidentId] = useState(searchParams.get('incidentId') || '');
  const [activePm, setActivePm] = useState<PostmortemItem | null>(null);
  const [generating, setGenerating] = useState(false);

  const { data: incidentsData } = useQuery({
    queryKey: ['incidents-picker', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ incidents: Array<{ id: string; incidentKey: string; title: string }> }>(
        '/api/v1/incidents?limit=50',
      ),
    enabled: Boolean(activeOrg),
  });

  const { data: pmData } = useQuery({
    queryKey: ['postmortems', activeOrg?.organizationId],
    queryFn: () => apiJson<{ postmortems: PostmortemItem[] }>('/api/v1/postmortems'),
    enabled: Boolean(activeOrg),
  });

  useEffect(() => {
    if (!selectedIncidentId && incidentsData?.incidents.length) {
      setSelectedIncidentId(incidentsData.incidents[0].id);
    }
  }, [incidentsData, selectedIncidentId]);

  useEffect(() => {
    const match = (pmData?.postmortems || []).find((p) => p.incidentId === selectedIncidentId);
    setActivePm(match || pmData?.postmortems[0] || null);
  }, [pmData, selectedIncidentId]);

  const handleGenerate = async () => {
    if (!selectedIncidentId) return;
    setGenerating(true);
    try {
      await apiJson(`/api/v1/postmortems/incident/${selectedIncidentId}/generate`, {
        method: 'POST',
      });
      toast({ title: 'Postmortem generated from incident records', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['postmortems'] });
    } catch (err) {
      toast({
        title: 'Postmortem generation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!activePm) return;
    try {
      await apiJson(`/api/v1/postmortems/${activePm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          executiveSummary: activePm.executiveSummary,
          rootCause: activePm.rootCause,
          resolutionProcess: activePm.resolutionProcess,
          impactAssessment: activePm.impactAssessment,
        }),
      });
      toast({ title: 'Postmortem saved', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['postmortems'] });
    } catch {
      toast({ title: 'Failed to save changes', variant: 'error' });
    }
  };

  const handleApprove = async () => {
    if (!activePm) return;
    try {
      await apiJson(`/api/v1/postmortems/${activePm.id}/approve`, { method: 'POST' });
      toast({ title: 'Postmortem approved', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['postmortems'] });
    } catch {
      toast({ title: 'Approval failed', variant: 'error' });
    }
  };

  const exportMarkdown = (pm: PostmortemItem) => {
    const md = [
      `# Postmortem: ${pm.incidentKey} — ${pm.incidentTitle}`,
      `Status: ${pm.status}`,
      `\n## Executive Summary\n${pm.executiveSummary}`,
      `\n## Incident Description\n${pm.incidentDescription}`,
      `\n## Impact Assessment\n${pm.impactAssessment}`,
      `\n## Detection Details\n${pm.detectionDetails}`,
      `\n## Root Cause\n${pm.rootCause}`,
      `\n## Contributing Factors\n${pm.contributingFactors.map((f) => `- ${f}`).join('\n')}`,
      `\n## Resolution Process\n${pm.resolutionProcess}`,
      `\n## Recovery Information\n${pm.recoveryInformation}`,
      `\n## What Went Well\n${pm.whatWentWell.map((w) => `- ${w}`).join('\n')}`,
      `\n## What Went Wrong\n${pm.whatWentWrong.map((w) => `- ${w}`).join('\n')}`,
      `\n## Lessons Learned\n${pm.lessonsLearned.map((l) => `- ${l}`).join('\n')}`,
      `\n## Preventive Actions\n${pm.preventiveActions.map((a) => `- ${a}`).join('\n')}`,
      `\n## Timeline\n${pm.timeline.map((t) => `- **${t.time}**: ${t.event}`).join('\n')}`,
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postmortem-${pm.incidentKey}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = (pm: PostmortemItem) => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`Postmortem: ${pm.incidentKey} - ${pm.incidentTitle}`, 14, 18, { maxWidth: 180 });
    doc.setFontSize(10);
    const body = [
      `Status: ${pm.status}`,
      `Executive Summary: ${pm.executiveSummary}`,
      `Impact: ${pm.impactAssessment}`,
      `Root Cause: ${pm.rootCause}`,
      `Resolution: ${pm.resolutionProcess}`,
      `Lessons Learned: ${pm.lessonsLearned.join('; ')}`,
      `Preventive Actions: ${pm.preventiveActions.join('; ')}`,
    ].join('\n\n');
    doc.text(body, 14, 34, { maxWidth: 180 });
    doc.save(`postmortem-${pm.incidentKey}.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Postmortem Studio</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Structured blameless engineering reports with review, approval, Markdown, and PDF export
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            aria-label="Select incident for postmortem"
            className="w-64"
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
          {hasPermission('postmortem:write') && (
            <Button onClick={handleGenerate} disabled={!selectedIncidentId || generating}>
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating...' : 'Generate Postmortem'}
            </Button>
          )}
        </div>
      </div>

      {!activePm ? (
        <EmptyState
          icon={FileText}
          title="No postmortems generated yet"
          description="Select an incident and generate a structured postmortem report backed by real incident timeline, RCA, and resolution records."
        />
      ) : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>
                {activePm.incidentKey} · {activePm.incidentTitle}
              </CardTitle>
              <div className="mt-1">
                <StatusBadge status={activePm.status} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => exportMarkdown(activePm)}>
                <Download className="w-3.5 h-3.5" />
                Markdown
              </Button>
              <Button size="sm" variant="outline" onClick={() => exportPdf(activePm)}>
                <Download className="w-3.5 h-3.5" />
                PDF
              </Button>
              {hasPermission('postmortem:write') && (
                <Button size="sm" variant="outline" onClick={handleSaveEdits}>
                  Save Edits
                </Button>
              )}
              {hasPermission('postmortem:approve') && activePm.status !== 'APPROVED' && (
                <Button size="sm" onClick={handleApprove}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold mb-1">Executive Summary</label>
                <Textarea
                  rows={3}
                  value={activePm.executiveSummary}
                  onChange={(e) => setActivePm({ ...activePm, executiveSummary: e.target.value })}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Impact Assessment</label>
                <Textarea
                  rows={3}
                  value={activePm.impactAssessment}
                  onChange={(e) => setActivePm({ ...activePm, impactAssessment: e.target.value })}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Root Cause</label>
                <Textarea
                  rows={3}
                  value={activePm.rootCause}
                  onChange={(e) => setActivePm({ ...activePm, rootCause: e.target.value })}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Resolution Process</label>
                <Textarea
                  rows={3}
                  value={activePm.resolutionProcess}
                  onChange={(e) => setActivePm({ ...activePm, resolutionProcess: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
              <div>
                <p className="font-semibold mb-1">What Went Well</p>
                <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                  {activePm.whatWentWell.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold mb-1">Lessons Learned</p>
                <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                  {activePm.lessonsLearned.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold mb-1">Preventive Actions</p>
                <ul className="list-disc pl-4 space-y-1 text-[#64748B]">
                  {activePm.preventiveActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
              <p className="font-semibold mb-2">Timeline</p>
              <div className="space-y-1.5">
                {activePm.timeline.map((t, i) => (
                  <div key={i} className="flex gap-3">
                    <span className="font-mono text-[#64748B] shrink-0">{t.time}</span>
                    <span>{t.event}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
