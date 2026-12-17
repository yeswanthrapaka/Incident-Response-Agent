import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES } from '../shared/constants.ts';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  SelectField,
  SeverityBadge,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

interface IncidentListItem {
  id: string;
  incidentKey: string;
  title: string;
  severity: string;
  status: string;
  category: string;
  environment: string;
  serviceName: string | null;
  teamName: string | null;
  ownerName: string | null;
  isRecurring: boolean;
  detectedAt: string;
}

export function IncidentListPage() {
  const { activeOrg, hasPermission } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [environment, setEnvironment] = useState('');

  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (status) params.set('status', status);
  if (severity) params.set('severity', severity);
  if (environment) params.set('environment', environment);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['incidents', activeOrg?.organizationId, params.toString()],
    queryFn: () =>
      apiJson<{ incidents: IncidentListItem[]; total: number }>(
        `/api/v1/incidents?${params.toString()}`,
      ),
    enabled: Boolean(activeOrg),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Incidents</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Track active outages, lifecycle transitions, ownership, and recurring patterns
          </p>
        </div>
        {hasPermission('incident:create') && (
          <Link to="/app/incidents/new">
            <Button>
              <Plus className="w-4 h-4" />
              Create Incident
            </Button>
          </Link>
        )}
      </div>

      {/* Filters */}
      <Card>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
            <Input
              aria-label="Search incidents"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search key, title, error..."
              className="pl-9"
            />
          </div>
          <SelectField
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
          <SelectField
            aria-label="Filter by severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option value="">All severities</option>
            {INCIDENT_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
          <SelectField
            aria-label="Filter by environment"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
          >
            <option value="">All environments</option>
            <option value="production">production</option>
            <option value="staging">staging</option>
            <option value="development">development</option>
            <option value="sandbox">sandbox</option>
          </SelectField>
        </div>
      </Card>

      {isLoading ? (
        <Skeleton className="h-64" />
      ) : error ? (
        <ErrorState
          message={error instanceof Error ? error.message : 'Failed to load incidents'}
          onRetry={() => refetch()}
        />
      ) : !data?.incidents.length ? (
        <EmptyState
          title="No incidents match these filters"
          description="Create an incident to begin AI triage, root cause analysis, and Hindsight memory correlation."
          action={
            hasPermission('incident:create') ? (
              <Link to="/app/incidents/new">
                <Button size="sm">Report Incident</Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                <th className="text-left px-4 py-3 font-medium">Key</th>
                <th className="text-left px-4 py-3 font-medium">Title</th>
                <th className="text-left px-3 py-3 font-medium">Severity</th>
                <th className="text-left px-3 py-3 font-medium">Status</th>
                <th className="text-left px-3 py-3 font-medium">Service</th>
                <th className="text-left px-3 py-3 font-medium">Environment</th>
                <th className="text-left px-3 py-3 font-medium">Owner</th>
                <th className="text-right px-4 py-3 font-medium">Detected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {data.incidents.map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                  <td className="px-4 py-3 font-mono whitespace-nowrap">
                    <Link to={`/app/incidents/${inc.id}`} className="text-[#2563EB] hover:underline font-medium">
                      {inc.incidentKey}
                    </Link>
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    <Link to={`/app/incidents/${inc.id}`} className="font-medium hover:underline block truncate">
                      {inc.title}
                    </Link>
                    <span className="text-[11px] text-[#64748B]">
                      {inc.category}
                      {inc.isRecurring ? ' · Recurring pattern' : ''}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <SeverityBadge severity={inc.severity} />
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={inc.status} />
                  </td>
                  <td className="px-3 py-3 text-[#64748B]">{inc.serviceName || '—'}</td>
                  <td className="px-3 py-3 font-mono text-[#64748B]">{inc.environment}</td>
                  <td className="px-3 py-3 text-[#64748B]">{inc.ownerName || 'Unassigned'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#64748B] whitespace-nowrap">
                    {formatDateTime(inc.detectedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
