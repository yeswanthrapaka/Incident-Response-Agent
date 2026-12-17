import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, FileText, FlaskConical, MessageSquare } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import { ALLOWED_STATUS_TRANSITIONS, INCIDENT_SEVERITIES } from '../shared/constants.ts';
import type { IncidentStatus } from '../shared/types.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Modal,
  SelectField,
  SeverityBadge,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../components/ui/Primitives.tsx';

interface IncidentDetailResponse {
  incident: {
    id: string;
    incidentKey: string;
    title: string;
    description: string;
    severity: string;
    status: IncidentStatus;
    category: string;
    environment: string;
    source: string;
    errorMessage: string;
    logs: string;
    stackTrace: string;
    impactDescription: string;
    isRecurring: boolean;
    detectedAt: string;
    acknowledgedAt: string | null;
    resolvedAt: string | null;
    closedAt: string | null;
    serviceId: string | null;
    ownerId: string | null;
    assignedTeamId: string | null;
  };
  service: { id: string; name: string } | null;
  assignedTeam: { id: string; name: string } | null;
  owner: { id: string; displayName: string; email: string } | null;
  reporter: { id: string; displayName: string; email: string } | null;
  events: Array<{ id: string; eventType: string; summary: string; createdAt: string }>;
  comments: Array<{ id: string; body: string; authorName: string; createdAt: string }>;
  attachments: Array<{ id: string; fileName: string; contentText: string; sizeBytes: number }>;
  rootCauseAnalyses: Array<{ id: string; hypothesisTitle: string; confidenceScore: number; isVerified: boolean }>;
  recommendations: Array<{ id: string; title: string; priority: string; riskLevel: string; approvalStatus: string }>;
  resolutions: Array<{ id: string; summary: string; outcome: string; retainedToMemory: boolean; createdAt: string }>;
  postmortem: { id: string; status: string } | null;
  similarIncidents: Array<{ id: string; incidentKey: string; title: string; similarity: number; status: string }>;
}

export function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [commentBody, setCommentBody] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSeverity, setEditSeverity] = useState('SEV-2');
  const [editRecurring, setEditRecurring] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['incident-detail', activeOrg?.organizationId, id],
    queryFn: () => apiJson<IncidentDetailResponse>(`/api/v1/incidents/${id}`),
    enabled: Boolean(activeOrg && id),
  });

  if (isLoading) return <Skeleton className="h-96" />;
  if (error || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Incident not found'}
        onRetry={() => refetch()}
      />
    );
  }

  const { incident } = data;
  const nextStatuses = ALLOWED_STATUS_TRANSITIONS[incident.status] || [];

  const handleTransition = async (nextStatus: IncidentStatus) => {
    setTransitioning(true);
    try {
      await apiJson(`/api/v1/incidents/${incident.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast({ title: `Status moved to ${nextStatus}`, variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['incident-detail', activeOrg?.organizationId, id] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    } catch (err) {
      toast({
        title: 'Transition failed',
        description: err instanceof Error ? err.message : 'Unable to transition status',
        variant: 'error',
      });
    } finally {
      setTransitioning(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    try {
      await apiJson(`/api/v1/incidents/${incident.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      setCommentBody('');
      queryClient.invalidateQueries({ queryKey: ['incident-detail', activeOrg?.organizationId, id] });
    } catch (err) {
      toast({
        title: 'Failed to post comment',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson(`/api/v1/incidents/${incident.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          severity: editSeverity,
          isRecurring: editRecurring,
        }),
      });
      setEditOpen(false);
      toast({ title: 'Incident updated', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['incident-detail', activeOrg?.organizationId, id] });
    } catch (err) {
      toast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span className="font-mono font-semibold text-[#2563EB]">{incident.incidentKey}</span>
            <span>·</span>
            <SeverityBadge severity={incident.severity} />
            <StatusBadge status={incident.status} />
            <span>·</span>
            <span className="font-mono">{incident.environment}</span>
            {data.service && (
              <>
                <span>·</span>
                <span>{data.service.name}</span>
              </>
            )}
          </div>
          <h1 className="text-xl font-display font-bold mt-2">{incident.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('incident:edit') && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditTitle(incident.title);
                setEditSeverity(incident.severity);
                setEditRecurring(incident.isRecurring);
                setEditOpen(true);
              }}
            >
              Edit / Escalate
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => navigate(`/app/investigations?incidentId=${incident.id}`)}
          >
            <Bot className="w-3.5 h-3.5" />
            AI Investigation
          </Button>
          <Button
            variant="teal"
            size="sm"
            onClick={() => navigate(`/app/evaluations?incidentId=${incident.id}`)}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Evaluate Memory
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/app/postmortems?incidentId=${incident.id}`)}
          >
            <FileText className="w-3.5 h-3.5" />
            Postmortem
          </Button>
        </div>
      </div>

      {/* Lifecycle Transition Bar */}
      {hasPermission('incident:edit') && nextStatuses.length > 0 && (
        <Card>
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#64748B]">
              Lifecycle Transitions (Current: <strong className="text-[#111827] dark:text-white">{incident.status}</strong>)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {nextStatuses.map((target) => (
                <Button
                  key={target}
                  size="sm"
                  variant={target === 'RESOLVED' || target === 'CLOSED' ? 'primary' : 'outline'}
                  disabled={transitioning}
                  onClick={() => handleTransition(target)}
                >
                  {(incident.status === 'RESOLVED' || incident.status === 'CLOSED') &&
                  target === 'INVESTIGATING'
                    ? 'Reopen Incident'
                    : `Move to ${target}`}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Incident Summary & Evidence</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-semibold text-[#64748B] mb-1">Description</p>
                <p className="whitespace-pre-wrap leading-relaxed">{incident.description}</p>
              </div>
              {incident.impactDescription && (
                <div>
                  <p className="text-xs font-semibold text-[#64748B] mb-1">Impact</p>
                  <p>{incident.impactDescription}</p>
                </div>
              )}
              {incident.errorMessage && (
                <div>
                  <p className="text-xs font-semibold text-[#64748B] mb-1">Error Message</p>
                  <pre className="p-3 rounded bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto">
                    {incident.errorMessage}
                  </pre>
                </div>
              )}
              {incident.logs && (
                <div>
                  <p className="text-xs font-semibold text-[#64748B] mb-1">Logs</p>
                  <pre className="p-3 rounded bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-56">
                    {incident.logs}
                  </pre>
                </div>
              )}
              {incident.stackTrace && (
                <div>
                  <p className="text-xs font-semibold text-[#64748B] mb-1">Stack Trace</p>
                  <pre className="p-3 rounded bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-56">
                    {incident.stackTrace}
                  </pre>
                </div>
              )}
              {data.attachments.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-[#64748B] mb-1">Attachments</p>
                  {data.attachments.map((a) => (
                    <div key={a.id} className="p-2.5 rounded border border-[#E2E8F0] dark:border-slate-800 text-xs">
                      <span className="font-mono font-medium">{a.fileName}</span> ({a.sizeBytes} bytes)
                      <pre className="mt-1 text-[11px] font-mono text-[#64748B] overflow-x-auto">
                        {a.contentText}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Engineering Comments */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#2563EB]" />
                <span>Engineering Discussion ({data.comments.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddComment} className="flex gap-2">
                <Textarea
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Log investigation notes, hypotheses, or verification updates..."
                />
                <Button type="submit" className="self-end">
                  Post
                </Button>
              </form>
              <div className="space-y-3">
                {data.comments.map((c) => (
                  <div key={c.id} className="p-3 rounded-md border border-[#E2E8F0] dark:border-slate-800 text-xs">
                    <div className="flex items-center justify-between text-[#64748B] mb-1">
                      <span className="font-medium text-[#111827] dark:text-slate-200">{c.authorName}</span>
                      <span className="tabular-nums">{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{c.body}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Metadata, Findings Summary & Timeline */}
        <div className="lg:col-span-4 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Metadata & Ownership</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Category</span>
                <span className="font-medium">{incident.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Source</span>
                <span className="font-medium">{incident.source}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Owner</span>
                <span className="font-medium">{data.owner?.displayName || data.owner?.email || 'Unassigned'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Assigned Team</span>
                <span className="font-medium">{data.assignedTeam?.name || 'Unassigned'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Detected</span>
                <span className="tabular-nums">{formatDateTime(incident.detectedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Acknowledged</span>
                <span className="tabular-nums">{formatDateTime(incident.acknowledgedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Resolved</span>
                <span className="tabular-nums">{formatDateTime(incident.resolvedAt)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Intelligence Summary</CardTitle>
              <Link to={`/app/resolutions?incidentId=${incident.id}`} className="text-xs text-[#2563EB] hover:underline">
                Resolution Hub
              </Link>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">RCA Hypotheses</span>
                <span className="font-mono">{data.rootCauseAnalyses.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Recommendations</span>
                <span className="font-mono">{data.recommendations.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Recorded Resolutions</span>
                <span className="font-mono">{data.resolutions.length}</span>
              </div>
              {data.resolutions.some((r) => r.retainedToMemory) && (
                <div className="p-2 rounded bg-[#14B8A6]/10 border border-[#14B8A6]/30 text-[#14B8A6] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Validated knowledge retained in Hindsight Cloud</span>
                </div>
              )}
            </CardContent>
          </Card>

          {data.similarIncidents.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Related Incidents (DB Similarity)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {data.similarIncidents.map((sim) => (
                  <Link
                    key={sim.id}
                    to={`/app/incidents/${sim.id}`}
                    className="block p-2 rounded border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
                  >
                    <div className="flex justify-between">
                      <span className="font-mono text-[#2563EB]">{sim.incidentKey}</span>
                      <span className="text-[#64748B] tabular-nums">{Math.round(sim.similarity * 100)}% match</span>
                    </div>
                    <p className="truncate mt-0.5">{sim.title}</p>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs max-h-80 overflow-y-auto">
              {data.events.map((ev) => (
                <div key={ev.id} className="pb-2.5 border-b border-[#E2E8F0] dark:border-slate-800 last:border-0">
                  <div className="flex items-center justify-between text-[#64748B]">
                    <span className="font-mono text-[11px]">{ev.eventType}</span>
                    <span className="tabular-nums">{formatDateTime(ev.createdAt)}</span>
                  </div>
                  <p className="mt-1">{ev.summary}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal open={editOpen} onOpenChange={setEditOpen} title="Edit Incident Details">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="ed-title" className="block text-xs font-medium mb-1">
              Title
            </label>
            <Input id="ed-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="ed-sev" className="block text-xs font-medium mb-1">
              Severity
            </label>
            <SelectField id="ed-sev" value={editSeverity} onChange={(e) => setEditSeverity(e.target.value)}>
              {INCIDENT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={editRecurring}
              onChange={(e) => setEditRecurring(e.target.checked)}
            />
            <span>Mark as recurring incident</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
