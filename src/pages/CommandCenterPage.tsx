import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Database,
  Plus,
  Server,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime, formatMinutes } from '../lib/utils.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  SelectField,
  SeverityBadge,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import type { IntegrationHealthReport } from '../shared/types.ts';

interface OverviewResponse {
  kpis: {
    totalIncidents: number;
    activeIncidents: number;
    criticalIncidents: number;
    resolvedIncidents: number;
    recurringIncidents: number;
    avgMttaMinutes: number | null;
    avgMttrMinutes: number | null;
    openInvestigations: number;
    severityDistribution: Array<{ severity: string; count: number }>;
    categoryDistribution: Array<{ category: string; count: number }>;
  };
  trends: Array<{ date: string; total: number; critical: number; resolved: number }>;
  serviceReliability: Array<{
    serviceId: string;
    name: string;
    criticality: string;
    incidentCount: number;
    activeCount: number;
  }>;
  teamWorkload: Array<{ teamId: string; name: string; totalAssigned: number; activeAssigned: number }>;
  liveActivity: {
    latestIncidents: Array<{
      id: string;
      incidentKey: string;
      title: string;
      severity: string;
      status: string;
      detectedAt: string;
    }>;
    recentAiSessions: Array<{
      id: string;
      incidentId: string;
      model: string;
      memoryMode: string;
      status: string;
      createdAt: string;
    }>;
    recentRecalls: Array<{
      id: string;
      queryOrDocumentId: string;
      status: string;
      resultsCount: number;
      createdAt: string;
    }>;
    recentRetains: Array<{
      id: string;
      queryOrDocumentId: string;
      status: string;
      createdAt: string;
    }>;
    pendingApprovals: Array<{
      id: string;
      incidentId: string;
      incidentKey: string;
      title: string;
      riskLevel: string;
      priority: string;
    }>;
  };
}

const SEV_COLORS: Record<string, string> = {
  'SEV-1': '#DC5252',
  'SEV-2': '#F59E0B',
  'SEV-3': '#2563EB',
  'SEV-4': '#64748B',
};

export function CommandCenterPage() {
  const { activeOrg } = useAuth();
  const [range, setRange] = useState<'24h' | '7d' | '30d' | '90d' | 'custom'>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const queryStr =
    range === 'custom' && customStart
      ? `range=custom&startDate=${encodeURIComponent(customStart)}${customEnd ? `&endDate=${encodeURIComponent(customEnd)}` : ''}`
      : `range=${range}`;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics-overview', activeOrg?.organizationId, queryStr],
    queryFn: () => apiJson<OverviewResponse>(`/api/v1/analytics/overview?${queryStr}`),
    enabled: Boolean(activeOrg),
  });

  const { data: healthData } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiJson<{ health: IntegrationHealthReport }>('/api/v1/system/health'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error instanceof Error ? error.message : 'Failed to load Command Center'} onRetry={() => refetch()} />;
  }

  const kpis = data?.kpis;
  const isEmptyDb = !kpis || kpis.totalIncidents === 0;

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Command Center</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {activeOrg?.organizationName} · Live PostgreSQL telemetry & Hindsight memory activity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            aria-label="Date range filter"
            value={range}
            onChange={(e) => setRange(e.target.value as typeof range)}
            className="w-40 h-8 text-xs"
          >
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="custom">Custom range</option>
          </SelectField>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 text-xs w-36"
              />
              <Input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 text-xs w-36"
              />
            </div>
          )}

          <Link to="/app/incidents/new">
            <Button size="sm">
              <Plus className="w-3.5 h-3.5" />
              New Incident
            </Button>
          </Link>
        </div>
      </div>

      {/* 8 KPI Cards (Calculated strictly from real DB records) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Incidents', value: kpis?.totalIncidents ?? 0 },
          { label: 'Active Incidents', value: kpis?.activeIncidents ?? 0 },
          { label: 'Critical (SEV-1)', value: kpis?.criticalIncidents ?? 0 },
          { label: 'Resolved Incidents', value: kpis?.resolvedIncidents ?? 0 },
          { label: 'Average MTTA', value: formatMinutes(kpis?.avgMttaMinutes) },
          { label: 'Average MTTR', value: formatMinutes(kpis?.avgMttrMinutes) },
          { label: 'Recurring Incidents', value: kpis?.recurringIncidents ?? 0 },
          { label: 'Open AI Investigations', value: kpis?.openInvestigations ?? 0 },
        ].map((card) => (
          <Card key={card.label}>
            <CardContent className="p-4">
              <p className="text-xs text-[#64748B] font-medium">{card.label}</p>
              <p className="text-2xl font-display font-bold mt-1.5 tabular-nums">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Honest Onboarding Empty State when no incidents exist yet */}
      {isEmptyDb ? (
        <EmptyState
          icon={AlertTriangle}
          title="No incidents recorded in this time window"
          description="Your PostgreSQL workspace is provisioned and ready. Register your services and report your first incident to activate multi-agent Groq analysis and Hindsight Cloud memory."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link to="/app/services">
                <Button variant="outline" size="sm">
                  Register Services
                </Button>
              </Link>
              <Link to="/app/incidents/new">
                <Button size="sm">Report First Incident</Button>
              </Link>
            </div>
          }
        />
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Incident Trends</CardTitle>
                <span className="text-xs text-[#64748B]">Daily volume</span>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="total" name="Total" stroke="#2563EB" strokeWidth={2} />
                    <Line type="monotone" dataKey="critical" name="SEV-1/2" stroke="#DC5252" strokeWidth={2} />
                    <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#22A06B" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Severity Distribution</CardTitle>
                <span className="text-xs text-[#64748B]">By tier</span>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={kpis.severityDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Incidents" radius={[4, 4, 0, 0]}>
                      {kpis.severityDistribution.map((entry) => (
                        <Cell
                          key={entry.severity}
                          fill={SEV_COLORS[entry.severity] || '#2563EB'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Service Reliability & Team Workload */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card>
              <CardHeader>
                <CardTitle>Service Reliability Summary</CardTitle>
                <Link to="/app/services" className="text-xs text-[#2563EB] hover:underline">
                  View Inventory
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                {data.serviceReliability.length === 0 ? (
                  <p className="p-5 text-xs text-[#64748B]">No services registered yet.</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                        <th className="text-left px-5 py-2.5 font-medium">Service</th>
                        <th className="text-left px-3 py-2.5 font-medium">Criticality</th>
                        <th className="text-right px-3 py-2.5 font-medium">Total</th>
                        <th className="text-right px-5 py-2.5 font-medium">Active</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                      {data.serviceReliability.map((s) => (
                        <tr key={s.serviceId} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                          <td className="px-5 py-2.5 font-medium">{s.name}</td>
                          <td className="px-3 py-2.5 text-[#64748B]">{s.criticality}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{s.incidentCount}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums font-medium">{s.activeCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Team Workload</CardTitle>
                <Link to="/app/teams" className="text-xs text-[#2563EB] hover:underline">
                  Manage Teams
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                {data.teamWorkload.length === 0 ? (
                  <p className="p-5 text-xs text-[#64748B]">No engineering teams configured yet.</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                        <th className="text-left px-5 py-2.5 font-medium">Team</th>
                        <th className="text-right px-3 py-2.5 font-medium">Assigned</th>
                        <th className="text-right px-5 py-2.5 font-medium">Active</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                      {data.teamWorkload.map((t) => (
                        <tr key={t.teamId} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                          <td className="px-5 py-2.5 font-medium">{t.name}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{t.totalAssigned}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums font-medium">{t.activeAssigned}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Live Activity & Integration Health Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Latest Incidents */}
        <Card>
          <CardHeader>
            <CardTitle>Latest Incidents</CardTitle>
            <Link to="/app/incidents" className="text-xs text-[#2563EB] flex items-center gap-1">
              All <ArrowRight className="w-3 h-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            {data?.liveActivity.latestIncidents.length ? (
              data.liveActivity.latestIncidents.map((inc) => (
                <Link
                  key={inc.id}
                  to={`/app/incidents/${inc.id}`}
                  className="block p-2.5 rounded-md border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#2563EB]">{inc.incidentKey}</span>
                    <div className="flex items-center gap-1.5">
                      <SeverityBadge severity={inc.severity} />
                      <StatusBadge status={inc.status} />
                    </div>
                  </div>
                  <p className="text-xs font-medium mt-1 truncate">{inc.title}</p>
                </Link>
              ))
            ) : (
              <p className="text-xs text-[#64748B]">No recent incidents.</p>
            )}
          </CardContent>
        </Card>

        {/* Hindsight Recall/Retain & AI Activity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#14B8A6]" />
              <span>Hindsight & AI Activity</span>
            </CardTitle>
            <Link to="/app/memory" className="text-xs text-[#14B8A6] hover:underline">
              Memory Hub
            </Link>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            <div>
              <p className="text-[11px] font-medium text-[#64748B] mb-1.5">Recent AI Sessions</p>
              {data?.liveActivity.recentAiSessions.length ? (
                <div className="space-y-1.5">
                  {data.liveActivity.recentAiSessions.slice(0, 3).map((s) => (
                    <div key={s.id} className="flex items-center justify-between text-xs py-1 border-b border-[#E2E8F0] dark:border-slate-800 last:border-0">
                      <span className="flex items-center gap-1.5 truncate">
                        <Bot className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        <span className="truncate">{s.model}</span>
                      </span>
                      <StatusBadge status={s.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No AI investigations executed yet.</p>
              )}
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
              <p className="text-[11px] font-medium text-[#64748B] mb-1.5">Hindsight Recall & Retain</p>
              {[...(data?.liveActivity.recentRecalls || []), ...(data?.liveActivity.recentRetains || [])].length ? (
                <div className="space-y-1.5">
                  {[...(data?.liveActivity.recentRecalls || []), ...(data?.liveActivity.recentRetains || [])]
                    .slice(0, 4)
                    .map((op) => (
                      <div key={op.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="truncate font-mono text-[11px]">{op.queryOrDocumentId}</span>
                        <StatusBadge status={op.status} />
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No Hindsight operations logged yet.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Pending Approvals & Core Integration Health */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#2563EB]" />
              <span>Approvals & System Health</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            <div>
              <p className="text-[11px] font-medium text-[#64748B] mb-1.5">
                Pending Human Approvals
              </p>
              {data?.liveActivity.pendingApprovals.length ? (
                <div className="space-y-1.5">
                  {data.liveActivity.pendingApprovals.slice(0, 3).map((rec) => (
                    <Link
                      key={rec.id}
                      to={`/app/incidents/${rec.incidentId}`}
                      className="block p-2 rounded border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[#2563EB]">{rec.incidentKey}</span>
                        <span className="text-[11px] text-[#64748B]">{rec.priority} · {rec.riskLevel}</span>
                      </div>
                      <p className="truncate mt-0.5 font-medium">{rec.title}</p>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No pending resolution approvals.</p>
              )}
            </div>

            {healthData?.health && (
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-800 space-y-2">
                <p className="text-[11px] font-medium text-[#64748B]">Core Infrastructure Status</p>
                {[
                  { name: 'PostgreSQL', status: healthData.health.postgresql.status },
                  { name: 'Firebase Auth', status: healthData.health.firebaseAuth.status },
                  { name: 'Groq AI Engine', status: healthData.health.groqAi.status },
                  { name: 'Hindsight Cloud', status: healthData.health.hindsightCloud.status },
                  { name: 'Redis Queue', status: healthData.health.redis.status },
                ].map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span>{item.name}</span>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
